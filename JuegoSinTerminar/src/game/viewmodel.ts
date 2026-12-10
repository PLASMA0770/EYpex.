import * as THREE from "three";
import { buildGun, stdMat, type GunModel } from "./gunmodels";
import type { WeaponDef } from "./weapons";
import type { LegendDef } from "./legends";
import { audio } from "./audio";
import { softTexture } from "./fx";

class Spring {
  x = 0;
  v = 0;
  constructor(public k: number, public c: number) {}
  step(dt: number, target = 0) {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (this.k * (target - this.x) - this.c * this.v) * h;
      this.x += this.v * h;
    }
  }
}
class Spring3 {
  x: Spring; y: Spring; z: Spring;
  constructor(k: number, c: number) { this.x = new Spring(k, c); this.y = new Spring(k, c); this.z = new Spring(k, c); }
  step(dt: number) { this.x.step(dt); this.y.step(dt); this.z.step(dt); }
}

const sm = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const seg = (t: number, a: number, b: number) => sm((t - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Key = [number, THREE.Vector3];
function kf(t: number, keys: Key[], out: THREE.Vector3) {
  if (t <= keys[0][0]) return out.copy(keys[0][1]);
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const a = keys[i - 1], b = keys[i];
      const k = sm((t - a[0]) / (b[0] - a[0] || 1));
      return out.copy(a[1]).lerp(b[1], k);
    }
  }
  return out.copy(keys[keys.length - 1][1]);
}

export interface VMState {
  speed: number;
  sprint: boolean;
  crouch: number;
  sliding: boolean;
  onGround: boolean;
  vy: number;
  lookDX: number;
  lookDY: number;
  ads: number;
  strafe: number;
  hidden: boolean;
}

interface Debris {
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  grav: number;
}

export class ViewModel {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.01, 20);
  pivot = new THREE.Group();
  gun: GunModel | null = null;
  def: WeaponDef | null = null;
  legend: LegendDef | null = null;

  sPos = new Spring3(150, 15);
  sRot = new Spring3(120, 12.5);
  sway = new Spring3(48, 8.5);
  slideSp = new Spring(1500, 40);
  bobPhase = 0;
  bobAmp = 0;
  t = 0;
  sprintB = 0;
  slideB = 0;
  crouchB = 0;
  airY = 0;
  adsB = 0;

  // draw / holster
  drawT = 1;
  drawDur = 0.4;
  holsterT = 0;
  pending: WeaponDef | null = null;

  // timers
  sinceShot = 10;
  pumpT = -1;
  boltT = -1;
  hammerT = 0;

  // reload
  rel = { on: false, t: 0, dur: 1, empty: false, mode: "mag" as "mag" | "shell", period: 0.4, lastT: 0, mark: 0 };
  // cast
  cast = { on: false, t: 0, dur: 0.6, style: "use" as "use" | "throw" | "place" | "ult" };

  // hands
  rFist = new THREE.Group();
  lFist = new THREE.Group();
  rArm = new THREE.Group();
  lArm = new THREE.Group();
  sleeveMat = new THREE.MeshStandardMaterial({ color: 0x3a6fd8, roughness: 0.6, metalness: 0.2 });
  gloveMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.75, metalness: 0.1 });
  accentMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.0 });
  gadget = new THREE.Mesh(new THREE.IcosahedronGeometry(0.04, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  gadgetGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));

  // muzzle flash
  flash = new THREE.Group();
  flashT = 0;
  flashLight = new THREE.PointLight(0xffb060, 0, 2.5, 2);
  flashMats: THREE.MeshBasicMaterial[] = [];

  debris: Debris[] = [];
  brassGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 6);
  brassMat = stdMat(0xd9a441, 0.9, 0.3);

  // tmp
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private v4 = new THREE.Vector3();
  private q1 = new THREE.Quaternion();
  hipPos = new THREE.Vector3(0.165, -0.1, -0.47);
  muzzleWorld = new THREE.Vector3();
  hasScope = false;

  constructor() {
    const s = this.scene;
    s.add(this.camera);
    s.add(new THREE.HemisphereLight(0xcfd9ff, 0x6b5546, 1.2));
    const key = new THREE.DirectionalLight(0xffd6a8, 3.0);
    key.position.set(1.5, 2, 1);
    s.add(key);
    const rim = new THREE.DirectionalLight(0x8fb0ff, 1.6);
    rim.position.set(-2, 1, -1);
    s.add(rim);
    s.add(this.pivot);
    s.add(this.rArm, this.lArm);
    s.add(this.flashLight);
    this.buildHands();
    this.gadget.visible = false;
    this.gadgetGlow.visible = false;
    this.gadgetGlow.scale.setScalar(0.35);
    s.add(this.gadget, this.gadgetGlow);

    // muzzle flash
    const tex = softTexture();
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshBasicMaterial({ map: tex, color: i === 0 ? 0xffe0a0 : 0xff9a40, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      this.flashMats.push(m);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      if (i === 1) p.rotation.z = Math.PI / 2;
      if (i === 2) p.rotation.y = Math.PI / 2;
      this.flash.add(p);
    }
    // longer streak
    const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.05), this.flashMats[1]);
    streak.position.z = -0.14;
    streak.rotation.x = 0;
    this.flash.add(streak);
    this.flash.visible = false;
  }

  private buildHands() {
    const gl = this.gloveMat;
    const acc = this.accentMat;
    // right fist (origin at grip centre)
    const box = (p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
      const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      me.position.set(x, y, z);
      p.add(me);
      return me;
    };
    const R = this.rFist;
    box(R, 0.036, 0.085, 0.075, gl, 0.034, 0, 0.012);
    for (let i = 0; i < 4; i++) {
      const f = box(R, 0.082, 0.0185, 0.034, gl, 0.0, 0.0285 - i * 0.019, -0.03);
      f.rotation.x = 0.0;
    }
    box(R, 0.022, 0.024, 0.07, gl, -0.032, 0.026, -0.018).rotation.y = 0.2;
    box(R, 0.05, 0.008, 0.05, acc, 0.034, 0.047, 0.01);
    box(R, 0.03, 0.04, 0.03, this.sleeveMat, 0.036, -0.0, 0.058);
    const L = this.lFist;
    box(L, 0.085, 0.03, 0.09, gl, 0, -0.034, 0.0);
    for (let i = 0; i < 4; i++) box(L, 0.022, 0.052, 0.018, gl, 0.047, -0.01, -0.034 + i * 0.022);
    box(L, 0.02, 0.045, 0.024, gl, -0.045, -0.005, -0.02).rotation.z = 0.1;
    box(L, 0.04, 0.008, 0.05, acc, 0, -0.049, 0.0);
    // forearms
    const sleeveGeo = new THREE.CylinderGeometry(0.037, 0.046, 1, 12);
    sleeveGeo.translate(0, 0.5, 0);
    for (const arm of [this.rArm, this.lArm]) {
      const sl = new THREE.Mesh(sleeveGeo, this.sleeveMat);
      sl.name = "sleeve";
      arm.add(sl);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.04, 12), this.gloveMat);
      cuff.position.y = 0.03;
      arm.add(cuff);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.0425, 0.0425, 0.008, 12), acc);
      ring.position.y = 0.055;
      arm.add(ring);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.1), this.gloveMat);
      pad.position.set(0, 0.22, 0.02);
      arm.add(pad);
    }
    this.scene.add(this.rFist, this.lFist);
  }

  setEnv(tex: THREE.Texture | null) {
    this.scene.environment = tex;
    this.scene.environmentIntensity = 0.75;
  }

  setLegend(l: LegendDef) {
    this.legend = l;
    this.sleeveMat.color.setHex(l.color);
    this.accentMat.color.setHex(l.accent);
    this.accentMat.emissive.setHex(l.accent);
    (this.gadget.material as THREE.MeshBasicMaterial).color.setHex(l.accent);
    this.gadgetGlow.material.color.setHex(l.accent);
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private buildGun(def: WeaponDef) {
    if (this.gun) this.pivot.remove(this.gun.root);
    this.gun = buildGun(def);
    this.def = def;
    this.hasScope = def.spec.sight === "scope" || def.spec.sight === "scopeLow";
    this.pivot.add(this.gun.root);
    this.gun.root.position.copy(this.gun.grip).multiplyScalar(-1);
    // muzzle flash attach
    this.gun.root.add(this.flash);
    this.flash.position.copy(this.gun.muzzle);
    this.flashLight.position.copy(this.gun.muzzle);
  }

  /** equip weapon with holster/draw anim */
  equip(def: WeaponDef, instant = false) {
    if (instant || !this.def) {
      this.buildGun(def);
      this.drawT = 0;
      this.drawDur = instant ? 0.01 : def.swap;
      if (instant) this.drawT = 1;
      this.rel.on = false;
      this.pending = null;
      this.holsterT = 0;
      return;
    }
    this.pending = def;
    this.holsterT = 0.13;
    this.rel.on = false;
    this.cast.on = false;
  }

  startReload(empty: boolean, dur: number, shells = 0) {
    if (!this.def) return;
    const shell = this.def.reloadType === "shell";
    this.rel = { on: true, t: 0, dur, empty, mode: shell ? "shell" : "mag", period: this.def.shellTime, lastT: 0, mark: 0 };
    void shells;
    this.droppedMag = false;
  }
  droppedMag = false;
  cancelReload() {
    this.rel.on = false;
    if (this.gun?.mag) {
      this.gun.mag.visible = true;
      this.gun.mag.position.copy(this.magRest());
    }
  }

  startCast(style: "use" | "throw" | "place" | "ult", dur: number) {
    this.cast = { on: true, t: 0, dur, style };
    this.rel.on = false;
    if (this.gun?.mag) this.gun.mag.visible = true;
    audio.play("whoosh");
  }

  private vMag = new THREE.Vector3();
  private magRest() {
    if (!this.gun || !this.def) return this.vMag.set(0, 0, 0);
    const s = this.def.spec;
    if (s.mag === "pistol") return this.vMag.set(0, -s.h * 0.5, this.gun.grip.z + 0.012);
    return this.vMag.set(0, -s.h / 2 + 0.005, s.magZ);
  }

  fire(ads: number, def: WeaponDef, lastShot: boolean) {
    if (!this.gun) return;
    const k = lerp(1, 0.5, ads);
    this.sPos.z.v += def.kickBack * 14 * k;
    this.sPos.y.v += def.kickBack * 2.0 * k * (Math.random() * 0.5 + 0.5);
    this.sPos.x.v += (Math.random() - 0.5) * def.kickBack * 3 * k;
    this.sRot.x.v += def.kickRot * 14 * k;
    this.sRot.y.v += (Math.random() - 0.5) * def.kickRot * 9 * k;
    this.sRot.z.v += (Math.random() - 0.5) * def.kickRot * 9 * k;
    this.slideSp.v += 1.7;
    this.sinceShot = 0;
    // muzzle flash
    this.flashT = 0.045 + (def.pellets > 1 ? 0.02 : 0);
    const sc = (def.pellets > 1 ? 0.3 : def.sound === "sniper" ? 0.35 : def.sound === "pdw" || def.sound === "pistol" ? 0.16 : 0.22) * (0.85 + Math.random() * 0.4) * lerp(1, 0.55, ads);
    this.flash.scale.set(sc, sc, sc);
    this.flash.rotation.z = Math.random() * 6.28;
    this.flash.visible = true;
    this.flashLight.intensity = 6 * lerp(1, 0.4, ads);
    // brass
    if (def.pellets === 1 || def.mode === "semi") this.spawnBrass(def.pellets > 1);
    if (def.mode === "pump") this.pumpT = -0.28;
    if (def.mode === "bolt") this.boltT = -0.4;
    if (this.gun?.hammer) this.hammerT = 1;
    void lastShot;
  }

  private spawnBrass(shell: boolean) {
    if (!this.gun || this.debris.length > 24) return;
    const m = new THREE.Mesh(shell ? new THREE.CylinderGeometry(0.009, 0.009, 0.04, 8) : this.brassGeo, shell ? stdMat(0xc8362a, 0.2, 0.6) : this.brassMat);
    this.gun.root.updateWorldMatrix(true, false);
    const p = this.gun.eject.clone().applyMatrix4(this.gun.root.matrixWorld);
    m.position.copy(p);
    this.scene.add(m);
    this.debris.push({
      mesh: m,
      vel: new THREE.Vector3(1.4 + Math.random() * 0.8, 1.1 + Math.random() * 0.8, 0.3 + Math.random() * 0.6),
      spin: new THREE.Vector3(Math.random() * 20, Math.random() * 20, Math.random() * 20),
      life: 1.0,
      grav: 9.8,
    });
  }

  private dropMag() {
    if (!this.gun?.mag) return;
    const src = this.gun.mag;
    this.gun.root.updateWorldMatrix(true, true);
    const clone = src.clone(true);
    const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3();
    src.matrixWorld.decompose(wp, wq, ws);
    clone.position.copy(wp);
    clone.quaternion.copy(wq);
    clone.scale.copy(ws);
    this.scene.add(clone);
    this.debris.push({ mesh: clone, vel: new THREE.Vector3(-0.2, -0.6, 0.4), spin: new THREE.Vector3(1.5, 0.6, -2), life: 0.9, grav: 7 });
  }

  land(v: number) {
    const k = Math.min(1, v / 9);
    this.sPos.y.v -= 0.5 * k;
    this.sRot.x.v += 0.8 * k;
  }
  jump() {
    this.sPos.y.v += 0.28;
    this.sRot.x.v -= 0.2;
  }
  hit(dir: number) {
    this.sRot.z.v += dir * 0.6;
    this.sRot.x.v += 0.3;
  }

  update(dt: number, s: VMState) {
    this.t += dt;
    const def = this.def;
    if (!def || !this.gun) return;
    const gun = this.gun;
    this.pivot.visible = !s.hidden;
    this.rFist.visible = this.lFist.visible = this.rArm.visible = this.lArm.visible = !s.hidden;

    // holster / draw
    if (this.holsterT > 0) {
      this.holsterT -= dt;
      if (this.holsterT <= 0 && this.pending) {
        this.buildGun(this.pending);
        this.drawDur = this.pending.swap;
        this.drawT = 0;
        this.pending = null;
        audio.play("draw");
      }
    } else if (this.drawT < 1) this.drawT = Math.min(1, this.drawT + dt / this.drawDur);

    // springs
    this.sPos.step(dt);
    this.sRot.step(dt);
    this.sway.step(dt);
    this.slideSp.step(dt);
    this.sinceShot += dt;
    // sway impulses from look
    const lk = 1 - s.ads * 0.65;
    const mx = Math.max(-60, Math.min(60, s.lookDX)), my = Math.max(-60, Math.min(60, s.lookDY));
    this.sway.y.v += mx * 0.028 * lk;
    this.sway.x.v += my * 0.022 * lk;
    this.sway.z.v += mx * 0.02 * lk;
    for (const sp of [this.sway.x, this.sway.y, this.sway.z]) sp.v = Math.max(-2.2, Math.min(2.2, sp.v));

    // blends
    const sprintTarget = s.sprint && !s.sliding && s.onGround && this.rel.on === false ? 1 : 0;
    this.sprintB = lerp(this.sprintB, sprintTarget * (1 - s.ads), 1 - Math.exp(-dt * 9));
    this.slideB = lerp(this.slideB, s.sliding ? 1 : 0, 1 - Math.exp(-dt * 10));
    this.crouchB = lerp(this.crouchB, s.crouch, 1 - Math.exp(-dt * 10));
    this.adsB = s.ads;
    this.airY = lerp(this.airY, s.onGround ? 0 : Math.max(-1, Math.min(1, s.vy / 8)), 1 - Math.exp(-dt * 8));

    // bob
    const spd = s.onGround ? s.speed : 0;
    const bt = Math.min(1, spd / 6.5) * (1 - s.ads * 0.8) * (s.sliding ? 0.15 : 1);
    this.bobAmp = lerp(this.bobAmp, bt, 1 - Math.exp(-dt * 8));
    this.bobPhase += dt * (spd * 1.55 + 1) * (s.sprint ? 1.12 : 1);
    const bp = this.bobPhase;
    const sprintBob = 1 + this.sprintB * 1.4;
    const bobX = Math.sin(bp) * 0.011 * this.bobAmp * sprintBob;
    const bobY = (Math.sin(bp * 2 + 0.6) * 0.008 - 0.002) * this.bobAmp * sprintBob;
    const bobRz = Math.sin(bp) * 0.025 * this.bobAmp * sprintBob;
    const bobRx = Math.sin(bp * 2) * 0.014 * this.bobAmp * sprintBob;
    const bobRy = Math.cos(bp) * 0.018 * this.bobAmp * sprintBob;
    // idle breath
    const idle = 1 - this.bobAmp;
    const ix = Math.sin(this.t * 0.9) * 0.0012 * idle * (1 - s.ads * 0.6);
    const iy = Math.sin(this.t * 1.5) * 0.0018 * idle * (1 - s.ads * 0.6);
    const irx = Math.sin(this.t * 1.3 + 1) * 0.004 * idle * (1 - s.ads * 0.6);
    // strafe lean
    const strafeRz = -s.strafe * 0.03 * (1 - s.ads) * this.bobAmp;

    // ---- compute gun origin in camera space
    const ads = sm(s.ads);
    const ar = def.spec.sight === "iron" ? 0.14 : def.spec.sight === "scope" ? 0.1 : def.spec.sight === "scopeLow" ? 0.12 : 0.2;
    const adsOrigin = this.v1.set(-gun.ads.x, -gun.ads.y, -ar - gun.ads.z);
    const hip = this.hipPos;
    const origin = this.v2.copy(hip).lerp(adsOrigin, ads);
    // pivot pos = origin + grip
    const pv = this.v3.copy(origin).add(gun.grip);

    // state offsets
    const pos = this.v4.set(bobX + ix, bobY + iy, 0);
    pos.x += this.sPos.x.x - this.sway.y.x * 0.05;
    pos.y += this.sPos.y.x - this.sway.x.x * 0.03 - this.airY * 0.012 - this.crouchB * 0.004;
    pos.z += this.sPos.z.x;
    let rx = this.sRot.x.x + this.sway.x.x + bobRx + irx;
    let ry = this.sRot.y.x + this.sway.y.x + bobRy;
    let rz = this.sRot.z.x + this.sway.z.x * 0.6 + bobRz + strafeRz;

    // sprint pose
    const sp = this.sprintB;
    pos.x += 0.055 * sp; pos.y += -0.1 * sp; pos.z += 0.04 * sp;
    rx += -0.42 * sp; ry += 0.62 * sp; rz += -0.1 * sp;
    // slide pose
    const sl = this.slideB;
    pos.x += 0.03 * sl; pos.y += -0.045 * sl;
    rz += 0.16 * sl; ry += 0.1 * sl; rx += 0.05 * sl;
    // jump / fall
    rx += this.airY * 0.06;

    // draw
    const dr = 1 - sm(this.drawT);
    const holst = this.holsterT > 0 ? 1 - this.holsterT / 0.13 : 0;
    const swapK = Math.max(dr, holst);
    pos.y += -0.3 * swapK; pos.x += 0.06 * swapK; pos.z += 0.05 * swapK;
    rx += -0.75 * swapK; ry += 0.35 * swapK; rz += -0.2 * swapK;
    // overshoot on draw end
    if (this.drawT < 1 && this.holsterT <= 0) rx += Math.sin(this.drawT * Math.PI) * 0.03;

    // hip default hand positions in gun-local
    const lh = this.v1.copy(gun.fore);
    const lhLocal = new THREE.Vector3().copy(lh);
    // recoil of slide parts
    const slOff = Math.max(0, this.slideSp.x) * 0.035;
    if (gun.slide) gun.slide.position.z = slOff;
    if (gun.bolt && def.spec.action === "charge") gun.bolt.position.z = gun.boltPos.z + slOff * 0.5;
    if (gun.hammer) {
      this.hammerT = Math.max(0, this.hammerT - dt * 3);
      gun.hammer.rotation.x = -0.5 - this.hammerT * 0.7;
    }

    // pump
    let pumpOff = 0;
    if (gun.pump) {
      if (this.pumpT > -1) {
        this.pumpT += dt;
        const k = this.pumpT / 0.5;
        if (this.pumpT > 0 && k < 1) {
          pumpOff = Math.sin(k * Math.PI) * 0.11;
          if (!this.pumpSnd && k > 0.4) { audio.play("pump"); this.pumpSnd = true; }
        }
        if (k >= 1) { this.pumpT = -1; this.pumpSnd = false; }
        if (this.pumpT > 0 && k < 1) { rx += Math.sin(k * Math.PI) * 0.03; }
      }
      gun.pump.position.z = -def.spec.len / 2 - def.spec.hg / 2 + pumpOff;
    }
    // bolt
    if (gun.bolt && def.spec.action === "bolt") {
      let lift = 0, back = 0;
      if (this.boltT > -1) {
        this.boltT += dt;
        const k = this.boltT / 0.85;
        if (this.boltT > 0 && k < 1) {
          lift = seg(k, 0, 0.18) - seg(k, 0.8, 1);
          back = seg(k, 0.18, 0.45) - seg(k, 0.45, 0.72);
          if (!this.boltSnd && k > 0.3) { audio.play("bolt"); this.boltSnd = true; }
          rx += Math.sin(k * Math.PI) * 0.02; rz += lift * -0.05;
        }
        if (k >= 1) { this.boltT = -1; this.boltSnd = false; }
      }
      gun.bolt.rotation.z = -lift * 0.9;
      gun.bolt.position.z = gun.boltPos.z + back * 0.085;
    }

    // ---- reload
    let magAttached = false;
    const gunMagRest = this.magRest().clone();
    let lhOverrideKeyed = false;
    if (this.rel.on) {
      const R = this.rel;
      R.t += dt;
      const t = Math.min(1, R.t / R.dur);
      if (R.mode === "mag" && gun.mag) {
        const mh = def.spec.magLen * 0.7;
        const well = gun.magwell;
        const hold = new THREE.Vector3(well.x, well.y - mh, well.z);
        const pulled = hold.clone().add(new THREE.Vector3(0, -0.12, 0.015));
        const pouch = new THREE.Vector3(well.x - 0.05, well.y - 0.26, well.z + 0.12);
        const below = new THREE.Vector3(well.x, well.y - mh - 0.12, well.z);
        const bolt = gun.boltPos.clone().add(new THREE.Vector3(0.0, 0.02, 0.0));
        const keys: Key[] = R.empty
          ? [[0, gun.fore], [0.12, hold], [0.26, pulled], [0.36, pouch], [0.46, pouch.clone().add(new THREE.Vector3(0, 0.02, 0))], [0.58, below], [0.66, hold], [0.74, bolt], [0.8, bolt.clone().add(new THREE.Vector3(0, 0, 0.07))], [0.85, bolt], [0.97, gun.fore], [1, gun.fore]]
          : [[0, gun.fore], [0.14, hold], [0.28, pulled], [0.38, pouch], [0.5, pouch.clone().add(new THREE.Vector3(0, 0.02, 0))], [0.64, below], [0.74, hold], [0.9, gun.fore], [1, gun.fore]];
        const T = R.empty ? { out: 0.3, grab: 0.46, ins: 0.66, tiltEnd: 0.88, rack: [0.74, 0.8, 0.85] } : { out: 0.32, grab: 0.5, ins: 0.74, tiltEnd: 0.86, rack: [] as number[] };
        kf(t, keys, lhLocal);
        lhOverrideKeyed = true;
        // mag state
        if (t < keys[1][0]) { /* at rest */ }
        else if (t < T.out) { gun.mag.visible = true; gun.mag.position.copy(lhLocal).add(this.v2.set(0, mh, 0)); }
        else if (t < T.grab) { if (!this.droppedMag) { this.dropMag(); this.droppedMag = true; audio.play("magout"); } gun.mag.visible = false; }
        else if (t < T.ins) { gun.mag.visible = true; gun.mag.position.copy(lhLocal).add(this.v2.set(0, mh, 0)); magAttached = true; }
        else { gun.mag.visible = true; gun.mag.position.copy(gunMagRest); }
        if (!R.mark && t >= T.ins) { R.mark = 1; audio.play("magin"); this.sRot.x.v += 0.5; this.sPos.y.v += 0.2; }
        if (R.empty && R.mark === 1 && t >= 0.8) { R.mark = 2; audio.play("rack"); this.sPos.z.v += 0.4; }
        // gun tilt
        const tilt = seg(t, 0, 0.12) - seg(t, T.tiltEnd, 1);
        pos.x += -0.05 * tilt; pos.y += 0.0 * tilt; pos.z += 0.03 * tilt;
        rx += 0.14 * tilt; ry += 0.2 * tilt; rz += -0.55 * tilt;
        // bolt slide on empty
        if (R.empty && gun.bolt) {
          const b = seg(t, 0.74, 0.8) - seg(t, 0.8, 0.86);
          gun.bolt.position.z = gun.boltPos.z + b * 0.06;
        }
        if (R.empty && gun.slide) {
          const b = seg(t, 0.74, 0.8) - seg(t, 0.8, 0.86);
          gun.slide.position.z = b * 0.035;
        }
        void magAttached;
        if (t >= 1) { R.on = false; gun.mag.position.copy(gunMagRest); gun.mag.visible = true; }
      } else if (R.mode === "mag") {
        // fallback for mag-less
        if (t >= 1) R.on = false;
      } else {
        // shell loop
        const inT = 0.22, outT = 0.25;
        const well = gun.loadPort;
        const pouch = new THREE.Vector3(well.x - 0.03, well.y - 0.15, well.z + 0.1);
        const tm = R.t;
        const loopEnd = R.dur - outT;
        const tilt = sm(tm / inT) * (1 - sm((tm - loopEnd) / outT));
        if (tm < inT) kf(tm / inT, [[0, gun.fore], [1, pouch]], lhLocal);
        else if (tm < loopEnd) {
          const ph = ((tm - inT) / R.period) % 1;
          kf(ph, [[0, pouch], [0.3, well.clone().add(new THREE.Vector3(0, -0.05, 0.02))], [0.5, well], [0.7, well.clone().add(new THREE.Vector3(0, -0.05, 0.02))], [1, pouch]], lhLocal);
          const cyc = Math.floor((tm - inT) / R.period);
          if (cyc !== R.mark - 1000 && ph > 0.45) { R.mark = cyc + 1000; audio.play("shell"); this.sRot.x.v += 0.15; this.sPos.y.v += 0.06; }
        } else kf((tm - loopEnd) / outT, [[0, pouch], [1, gun.fore]], lhLocal);
        lhOverrideKeyed = true;
        pos.x += -0.04 * tilt; pos.z += 0.03 * tilt;
        rx += 0.18 * tilt; ry += 0.22 * tilt; rz += -0.5 * tilt;
        if (gun.cylinder) gun.cylinder.rotation.z = tilt * 0.0 + tm * 5;
        if (tm >= R.dur) R.on = false;
      }
    } else if (gun.mag && !this.rel.on) {
      gun.mag.visible = true;
      gun.mag.position.copy(gunMagRest);
    }
    void lhOverrideKeyed;

    // pump offset also moves left hand
    if (gun.pump) lhLocal.z += pumpOff;

    // ---- cast
    let castW = 0;
    const castCam = new THREE.Vector3();
    if (this.cast.on) {
      const C = this.cast;
      C.t += dt;
      const k = Math.min(1, C.t / C.dur);
      castW = seg(k, 0, 0.18) * (1 - seg(k, 0.78, 1));
      const dip = castW;
      pos.y += -0.07 * dip; pos.x += 0.02 * dip;
      rx += -0.18 * dip; rz += 0.1 * dip;
      if (C.style === "ult") { pos.y += -0.05 * dip; rx += -0.25 * dip; ry += 0.2 * dip; }
      const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      if (C.style === "use") kf(k, [[0, P(-0.14, -0.2, -0.3)], [0.2, P(-0.09, -0.08, -0.34)], [0.7, P(-0.09, -0.08, -0.34)], [1, P(-0.14, -0.2, -0.3)]], castCam);
      else if (C.style === "throw") kf(k, [[0, P(-0.12, -0.22, -0.3)], [0.3, P(-0.14, -0.1, -0.18)], [0.46, P(-0.04, -0.04, -0.6)], [1, P(-0.1, -0.2, -0.4)]], castCam);
      else if (C.style === "place") kf(k, [[0, P(-0.12, -0.2, -0.3)], [0.3, P(-0.07, -0.3, -0.34)], [0.6, P(-0.07, -0.34, -0.4)], [1, P(-0.12, -0.2, -0.3)]], castCam);
      else kf(k, [[0, P(-0.14, -0.2, -0.3)], [0.3, P(-0.06, -0.02, -0.38)], [0.75, P(-0.06, -0.02, -0.38)], [1, P(-0.14, -0.2, -0.3)]], castCam);
      const showGad = C.style === "throw" ? k < 0.46 : k > 0.08 && k < 0.85;
      this.gadget.visible = showGad;
      this.gadgetGlow.visible = showGad;
      const gs = C.style === "ult" ? 1.8 : 1;
      this.gadget.scale.setScalar(gs * (0.8 + Math.sin(this.t * 22) * 0.12));
      this.gadget.rotation.x += dt * 6;
      this.gadget.rotation.y += dt * 8;
      this.gadgetGlow.scale.setScalar(0.28 * gs * (1 + Math.sin(this.t * 18) * 0.15));
      if (k >= 1) { C.on = false; this.gadget.visible = false; this.gadgetGlow.visible = false; }
    }

    // ---- apply gun transform
    this.pivot.position.copy(pv).add(pos);
    this.pivot.rotation.set(rx, ry, rz, "YXZ");
    this.pivot.updateMatrixWorld(true);

    // muzzle flash fade
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) { this.flash.visible = false; this.flashLight.intensity = 0; }
      else this.flashLight.intensity *= 0.7;
    }
    gun.root.localToWorld(this.muzzleWorld.copy(gun.muzzle));
    this.flashLight.position.copy(this.muzzleWorld);

    // ---- hands
    const gripW = gun.root.localToWorld(this.v1.copy(gun.grip));
    this.rFist.position.copy(gripW);
    this.rFist.quaternion.copy(this.pivot.quaternion);
    if (def.spec.grip === "pistol") this.rFist.rotateX(-0.2);
    const lhW = gun.root.localToWorld(this.v2.copy(lhLocal));
    if (castW > 0) lhW.lerp(castCam, castW);
    this.lFist.position.copy(lhW);
    this.lFist.quaternion.copy(this.pivot.quaternion);
    if (castW > 0) {
      this.q1.setFromEuler(new THREE.Euler(-0.3 * castW, 0.2 * castW, -0.2 * castW));
      this.lFist.quaternion.multiply(this.q1);
    }
    if (def.spec.grip === "pistol" || def.spec.action === "hammer") this.lFist.rotateY(-0.2);
    this.gadget.position.copy(this.lFist.position).add(this.v3.set(0.0, 0.05, -0.03));
    this.gadgetGlow.position.copy(this.gadget.position);

    this.placeArm(this.rArm, this.rFist.position, this.v3.set(0.42, -0.62, 0.45), -1);
    this.placeArm(this.lArm, this.lFist.position, this.v3.set(-0.4, -0.62, 0.4), 1);

    // ---- debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.vel.y -= d.grav * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.spin.x * dt;
      d.mesh.rotation.y += d.spin.y * dt;
      d.mesh.rotation.z += d.spin.z * dt;
      if (d.life <= 0 || d.mesh.position.y < -1) {
        this.scene.remove(d.mesh);
        this.debris.splice(i, 1);
      }
    }
  }
  private pumpSnd = false;
  private boltSnd = false;

  private placeArm(arm: THREE.Group, wrist: THREE.Vector3, anchor: THREE.Vector3, _side: number) {
    const dir = this.v4.copy(anchor).sub(wrist);
    const len = dir.length();
    dir.normalize();
    arm.position.copy(wrist);
    arm.quaternion.setFromUnitVectors(this.q1.identity() && new THREE.Vector3(0, 1, 0), dir);
    const sl = arm.getObjectByName("sleeve");
    if (sl) sl.scale.set(1, len, 1);
  }

  get adsFov() {
    return 1;
  }
}
