import * as THREE from "three";
import type { LegendDef } from "./legends";
import type { WeaponDef } from "./weapons";
import { buildGun, type GunModel } from "./gunmodels";

export interface PoseOpts {
  t: number;
  speed: number; // horizontal speed m/s
  crouch: number; // 0..1
  pitch: number;
  sprint: boolean;
  relaxed?: boolean;
  recoil?: number;
  dead?: number; // seconds since death (<0 alive)
  lean?: number;
}

const geoBox = new Map<string, THREE.BoxGeometry>();
function boxG(w: number, h: number, d: number) {
  const k = `${w}|${h}|${d}`;
  let g = geoBox.get(k);
  if (!g) { g = new THREE.BoxGeometry(w, h, d); geoBox.set(k, g); }
  return g;
}

export class CharModel {
  root = new THREE.Group();
  hips = new THREE.Group();
  upper = new THREE.Group();
  head = new THREE.Group();
  legL = new THREE.Group();
  legR = new THREE.Group();
  kneeL = new THREE.Group();
  kneeR = new THREE.Group();
  armUpL = new THREE.Group();
  armUpR = new THREE.Group();
  armLoL = new THREE.Group();
  armLoR = new THREE.Group();
  gunHolder = new THREE.Group();
  gun: GunModel | null = null;
  gunId = "";
  mats: THREE.MeshStandardMaterial[] = [];
  ghostMat = new THREE.MeshBasicMaterial({ color: 0xff4040, transparent: true, opacity: 0.55, depthFunc: THREE.GreaterDepth, depthWrite: false });
  ghosts: THREE.Mesh[] = [];
  alpha = 1;
  phase = 0;
  recoilKick = 0;
  bodyScaleX = 1;
  private shoulderL = new THREE.Vector3(-0.24, 0.47, 0);
  private shoulderR = new THREE.Vector3(0.24, 0.47, 0);
  private l1 = 0.27;
  private l2 = 0.27;

  constructor(public legend: LegendDef) {
    this.build();
  }

  private mat(color: number, metal = 0.3, rough = 0.6, emissive = 0, ei = 0) {
    const m = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive, emissiveIntensity: ei });
    this.mats.push(m);
    return m;
  }

  private mesh(parent: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, ghost = true): THREE.Mesh {
    const me = new THREE.Mesh(boxG(w, h, d), m);
    me.position.set(x, y, z);
    me.castShadow = true;
    parent.add(me);
    if (ghost) this.addGhost(me);
    return me;
  }
  private addGhost(me: THREE.Mesh) {
    const gm = new THREE.Mesh(me.geometry, this.ghostMat);
    gm.visible = false;
    gm.renderOrder = 999;
    me.add(gm);
    this.ghosts.push(gm);
  }
  private shape(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, ghost = true): THREE.Mesh {
    const me = new THREE.Mesh(geo, m);
    me.position.set(x, y, z);
    me.castShadow = true;
    parent.add(me);
    if (ghost) this.addGhost(me);
    return me;
  }

  private build() {
    const L = this.legend;
    const prim = this.mat(L.color, 0.25, 0.55);
    const sec = this.mat(L.color2, 0.35, 0.6);
    const acc = this.mat(L.accent, 0.2, 0.4, L.accent, 1.4);
    const skin = this.mat(0xc79a78, 0.0, 0.8);
    const glove = this.mat(0x17181c, 0.1, 0.8);
    const id = L.id;
    const sx = id === "rook" ? 1.22 : id === "wisp" ? 0.9 : 1;
    this.bodyScaleX = sx;

    this.root.add(this.hips);
    this.hips.position.y = 0.92;
    this.hips.add(this.upper);

    // legs
    for (const side of [-1, 1]) {
      const leg = side < 0 ? this.legL : this.legR;
      const knee = side < 0 ? this.kneeL : this.kneeR;
      leg.position.set(side * 0.1 * sx, 0, 0);
      this.hips.add(leg);
      this.mesh(leg, 0.16 * sx, 0.45, 0.18, sec, 0, -0.22, 0);
      this.mesh(leg, 0.17 * sx, 0.1, 0.19, prim, 0, -0.1, 0);
      knee.position.y = -0.44;
      leg.add(knee);
      this.mesh(knee, 0.14 * sx, 0.44, 0.16, sec, 0, -0.22, 0.0);
      this.mesh(knee, 0.16 * sx, 0.1, 0.18, prim, 0, -0.02, -0.02);
      this.mesh(knee, 0.16 * sx, 0.1, 0.27, glove, 0, -0.44, -0.04);
      if (id === "blitz") this.mesh(knee, 0.08, 0.08, 0.06, acc, 0, -0.38, 0.1);
      if (id === "rook") this.mesh(knee, 0.2, 0.18, 0.04, prim, 0, -0.08, -0.1);
    }
    // torso
    this.mesh(this.upper, 0.4 * sx, 0.52, 0.24, prim, 0, 0.27, 0);
    this.mesh(this.upper, 0.42 * sx, 0.08, 0.26, glove, 0, 0.02, 0);
    this.mesh(this.upper, 0.32 * sx, 0.24, 0.05, sec, 0, 0.36, -0.14);
    this.mesh(this.upper, 0.12 * sx, 0.03, 0.055, acc, 0, 0.4, -0.145);
    this.mesh(this.upper, 0.3 * sx, 0.32, 0.12, sec, 0, 0.3, 0.17);
    // shoulders
    for (const s of [-1, 1]) {
      this.shape(this.upper, new THREE.SphereGeometry(0.095, 12, 10), prim, s * 0.25 * sx, 0.5, 0);
    }
    // head
    this.head.position.y = 0.66;
    this.upper.add(this.head);
    this.mesh(this.head, 0.07, 0.08, 0.07, skin, 0, -0.02, 0, false);
    const helmet = this.shape(this.head, new THREE.SphereGeometry(0.135, 16, 12), prim, 0, 0.1, 0);
    helmet.scale.set(1, 1.02, 1.05);
    this.mesh(this.head, 0.2, 0.06, 0.06, acc, 0, 0.1, -0.112);

    // arms (meshes hanging along -y)
    for (const side of [-1, 1]) {
      const up = side < 0 ? this.armUpL : this.armUpR;
      const lo = side < 0 ? this.armLoL : this.armLoR;
      this.upper.add(up, lo);
      this.mesh(up, 0.095, this.l1, 0.095, prim, 0, -this.l1 / 2, 0);
      this.mesh(lo, 0.08, this.l2, 0.08, sec, 0, -this.l2 / 2, 0);
      this.mesh(lo, 0.09, 0.09, 0.1, glove, 0, -this.l2 - 0.02, 0);
    }

    // gun holder
    this.upper.add(this.gunHolder);
    this.gunHolder.position.set(0.1, 0.4, -0.25);

    // ----- legend accessories
    switch (id) {
      case "blitz": {
        this.mesh(this.head, 0.22, 0.07, 0.07, acc, 0, 0.17, -0.1);
        this.mesh(this.head, 0.2, 0.04, 0.05, sec, 0, 0.17, -0.07);
        for (let i = 0; i < 4; i++) this.mesh(this.head, 0.03, 0.08 + i * 0.015, 0.1 - i * 0.012, prim, 0, 0.25 + i * 0.005, 0.0 + i * 0.045 - 0.05);
        this.mesh(this.upper, 0.34, 0.1, 0.06, acc, 0, 0.1, 0.24);
        this.shape(this.upper, new THREE.CylinderGeometry(0.03, 0.04, 0.12, 8), acc, -0.1, 0.18, 0.25);
        this.shape(this.upper, new THREE.CylinderGeometry(0.03, 0.04, 0.12, 8), acc, 0.1, 0.18, 0.25);
        break;
      }
      case "rook": {
        for (const s of [-1, 1]) {
          this.mesh(this.upper, 0.2, 0.1, 0.24, sec, s * 0.31, 0.58, 0);
          this.mesh(this.upper, 0.2, 0.03, 0.24, acc, s * 0.31, 0.64, 0);
        }
        this.mesh(this.head, 0.29, 0.1, 0.29, sec, 0, 0.19, 0);
        this.mesh(this.head, 0.26, 0.05, 0.05, acc, 0, 0.1, -0.138);
        this.mesh(this.upper, 0.42, 0.06, 0.28, acc, 0, 0.52, 0);
        this.mesh(this.upper, 0.2, 0.3, 0.04, acc, 0, 0.3, -0.162);
        break;
      }
      case "wisp": {
        const hood = this.shape(this.head, new THREE.SphereGeometry(0.17, 14, 12), sec, 0, 0.08, 0.04);
        hood.scale.set(1, 1.1, 1.15);
        this.mesh(this.head, 0.04, 0.2, 0.06, sec, 0, 0.2, 0.18).rotation.x = 0.6;
        this.mesh(this.head, 0.04, 0.03, 0.03, acc, -0.05, 0.1, -0.13);
        this.mesh(this.head, 0.04, 0.03, 0.03, acc, 0.05, 0.1, -0.13);
        this.mesh(this.upper, 0.38, 0.75, 0.03, sec, 0, 0.1, 0.23);
        this.mesh(this.upper, 0.3, 0.03, 0.04, acc, 0, 0.45, 0.22);
        break;
      }
      case "hex": {
        this.mesh(this.head, 0.26, 0.09, 0.05, acc, 0, 0.1, -0.12);
        this.shape(this.head, new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), sec, 0.14, 0.24, 0.0);
        this.shape(this.head, new THREE.SphereGeometry(0.022, 8, 8), acc, 0.14, 0.4, 0.0);
        this.shape(this.upper, new THREE.CylinderGeometry(0.15, 0.15, 0.025, 14), sec, 0, 0.52, 0.28).rotation.x = Math.PI / 2 - 0.4;
        this.mesh(this.upper, 0.3, 0.4, 0.16, sec, 0, 0.3, 0.2);
        this.mesh(this.upper, 0.1, 0.1, 0.03, acc, -0.12, 0.38, -0.15);
        break;
      }
      case "ember": {
        const mask = this.mesh(this.head, 0.2, 0.17, 0.05, sec, 0, 0.04, -0.12);
        mask.rotation.x = 0.1;
        this.mesh(this.head, 0.03, 0.04, 0.03, acc, -0.045, 0.07, -0.15);
        this.mesh(this.head, 0.03, 0.04, 0.03, acc, 0.045, 0.07, -0.15);
        this.mesh(this.head, 0.1, 0.02, 0.03, acc, 0, -0.02, -0.15);
        for (let i = 0; i < 3; i++) {
          const c = this.shape(this.head, new THREE.ConeGeometry(0.04, 0.2 - i * 0.03, 6), i === 1 ? acc : prim, 0, 0.27, -0.06 + i * 0.07);
          c.rotation.x = 0.2 * (i - 1) + 0.3;
        }
        for (const s of [-1, 1]) {
          const sp = this.shape(this.upper, new THREE.ConeGeometry(0.04, 0.16, 6), sec, s * 0.3, 0.64, 0);
          sp.rotation.z = -s * 0.5;
        }
        this.shape(this.upper, new THREE.CylinderGeometry(0.06, 0.06, 0.4, 10), prim, -0.09, 0.3, 0.24);
        this.shape(this.upper, new THREE.CylinderGeometry(0.06, 0.06, 0.4, 10), prim, 0.09, 0.3, 0.24);
        this.mesh(this.upper, 0.3, 0.04, 0.04, acc, 0, 0.3, 0.3);
        break;
      }
      case "sera": {
        const halo = this.shape(this.head, new THREE.TorusGeometry(0.2, 0.012, 8, 28), acc, 0, 0.12, 0.2);
        halo.rotation.x = Math.PI / 2 - 0.5;
        this.mesh(this.head, 0.19, 0.07, 0.05, acc, 0, 0.1, -0.12);
        this.mesh(this.upper, 0.1, 0.03, 0.055, acc, 0, 0.4, -0.15);
        this.mesh(this.upper, 0.03, 0.1, 0.055, acc, 0, 0.4, -0.15);
        this.mesh(this.upper, 0.3, 0.38, 0.14, sec, 0, 0.3, 0.19);
        this.shape(this.upper, new THREE.SphereGeometry(0.07, 10, 8), acc, 0, 0.5, 0.3);
        break;
      }
    }
    this.root.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = true) : null));
  }

  setWeapon(def: WeaponDef) {
    if (this.gunId === def.id) return;
    if (this.gun) this.gunHolder.remove(this.gun.root);
    this.gun = buildGun(def);
    this.gunId = def.id;
    this.gunHolder.add(this.gun.root);
    this.gun.root.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = true) : null));
    const g = this.gun.grip;
    this.gunHolder.userData.grip = g.clone();
  }

  setAlpha(a: number) {
    if (Math.abs(a - this.alpha) < 0.001) return;
    this.alpha = a;
    for (const m of this.mats) {
      m.transparent = a < 0.99;
      m.opacity = a;
      m.depthWrite = a > 0.5;
    }
    if (this.gun) this.gun.root.visible = a > 0.3;
  }

  setGhost(on: boolean, color = 0xff4040) {
    this.ghostMat.color.set(color);
    for (const g of this.ghosts) g.visible = on;
  }

  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();
  private tmpE = new THREE.Vector3();
  private tmpD = new THREE.Vector3();
  private down = new THREE.Vector3(0, -1, 0);

  private ik(up: THREE.Group, lo: THREE.Group, S: THREE.Vector3, T: THREE.Vector3, pole: THREE.Vector3) {
    const d = this.tmpD.subVectors(T, S);
    let dist = d.length();
    const max = this.l1 + this.l2 - 0.01;
    if (dist > max) dist = max;
    if (dist < 0.08) dist = 0.08;
    d.normalize();
    const a = (this.l1 * this.l1 - this.l2 * this.l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, this.l1 * this.l1 - a * a));
    const perp = this.tmpA.copy(pole).addScaledVector(d, -pole.dot(d));
    if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0);
    perp.normalize();
    const E = this.tmpE.copy(S).addScaledVector(d, a).addScaledVector(perp, h);
    up.position.copy(S);
    this.tmpB.subVectors(E, S).normalize();
    up.quaternion.setFromUnitVectors(this.down, this.tmpB);
    lo.position.copy(E);
    const hand = this.tmpA.copy(S).addScaledVector(d, dist);
    this.tmpB.subVectors(hand, E).normalize();
    lo.quaternion.setFromUnitVectors(this.down, this.tmpB);
  }

  pose(p: PoseOpts) {
    if (p.dead !== undefined && p.dead >= 0) {
      const k = Math.min(1, p.dead / 0.55);
      const e = 1 - (1 - k) * (1 - k);
      this.root.rotation.x = e * 1.45;
      this.hips.position.y = 0.92 - e * 0.45;
      this.legL.rotation.x = e * 0.3;
      this.legR.rotation.x = -e * 0.2;
      this.upper.rotation.x = 0;
      return;
    }
    this.root.rotation.x = 0;
    const c = p.crouch;
    const sp = Math.min(p.speed, 9);
    this.phase += (sp * 1.05 * 0.016 * 60 * 0.0) + 0; // phase advanced by caller via dt below
    const amp = Math.min(1, sp / 5) * (p.sprint ? 1.05 : 0.75) * (1 - c * 0.6);
    const ph = this.phase;
    const sw = Math.sin(ph);
    const hipY = 0.92 - 0.38 * c + (sp > 0.5 ? Math.abs(Math.cos(ph)) * 0.025 * amp : 0);
    this.hips.position.y = hipY;
    this.legL.rotation.x = c * 1.0 + sw * 0.85 * amp;
    this.legR.rotation.x = c * 1.0 - sw * 0.85 * amp;
    this.kneeL.rotation.x = -c * 1.9 - Math.max(0, -Math.cos(ph + 0.6)) * 0.95 * amp;
    this.kneeR.rotation.x = -c * 1.9 - Math.max(0, Math.cos(ph + 0.6)) * 0.95 * amp;
    this.legL.rotation.z = 0;
    // upper body
    const breathe = Math.sin(p.t * 1.7) * 0.008;
    this.upper.position.y = 0;
    this.upper.rotation.x = p.pitch * 0.55 + c * 0.12 + (p.sprint ? 0.12 : 0);
    this.upper.rotation.z = (p.lean ?? 0) * 0.1 + Math.sin(ph) * 0.02 * amp;
    this.upper.position.y = breathe;
    this.head.rotation.x = p.pitch * 0.4 - this.upper.rotation.x * 0.6 + p.pitch * 0.0;
    // gun hold
    const relaxed = p.relaxed ? 1 : 0;
    const sprint = p.sprint ? 1 : 0;
    const kick = (p.recoil ?? 0);
    this.gunHolder.rotation.set(-sprint * 0.55 + relaxed * 0.7, relaxed * 0.1, 0);
    const gp = this.gunHolder.userData.grip as THREE.Vector3 | undefined;
    const gunLen = this.gun ? this.gun.len : 0.5;
    const base = this.tmpB.set(0.11 - relaxed * 0.03, 0.4 - sprint * 0.1 - relaxed * 0.12, -0.2 - gunLen * 0.05 + kick * 0.06 - relaxed * 0.02);
    if (gp) this.gunHolder.position.copy(base).sub(gp.clone().applyEuler(this.gunHolder.rotation));
    else this.gunHolder.position.copy(base);
    // recoil animates gun parts
    if (this.gun) {
      if (this.gun.slide) this.gun.slide.position.z = kick * 0.03;
    }
    // IK arms
    this.gunHolder.updateMatrix();
    if (this.gun) {
      const rh = this.gun.grip.clone().applyMatrix4(this.gunHolder.matrix);
      const lh = this.gun.fore.clone().applyMatrix4(this.gunHolder.matrix);
      rh.x += 0.0;
      this.ik(this.armUpR, this.armLoR, this.shoulderR, rh, new THREE.Vector3(0.6, -1, 0.3));
      this.ik(this.armUpL, this.armLoL, this.shoulderL, lh, new THREE.Vector3(-0.6, -1, 0.3));
    }
  }

  advance(dt: number, speed: number) {
    this.phase += dt * (3.2 + Math.min(speed, 8) * 0.95);
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry && !geoBox.has("x")) {
        /* shared geometry cached */
      }
    });
    for (const m of this.mats) m.dispose();
    this.ghostMat.dispose();
  }
}

export function buildCharacter(legend: LegendDef, weapon: WeaponDef): CharModel {
  const m = new CharModel(legend);
  m.setWeapon(weapon);
  return m;
}
