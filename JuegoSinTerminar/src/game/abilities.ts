import * as THREE from "three";
import type { Game } from "./game";
import { Actor, makeW } from "./actor";
import { WEAPON_MAP } from "./weapons";
import { audio } from "./audio";

export interface Effect {
  update(dt: number): boolean;
  dispose(): void;
  kind?: string;
  owner?: Actor;
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function flatFwd(G: Game, a: Actor): THREE.Vector3 {
  const f = G.forward(a, V(), false);
  f.y = 0;
  if (f.lengthSq() < 1e-4) f.set(-Math.sin(a.yaw), 0, -Math.cos(a.yaw));
  return f.normalize();
}

/** a point `dist` metres ahead along the ground, stopping before walls */
function groundAhead(G: Game, a: Actor, dist: number): THREE.Vector3 {
  const f = flatFwd(G, a);
  const o = V(a.pos.x, a.pos.y + 0.6, a.pos.z);
  const t = G.world.rayWorld(o.x, o.y, o.z, f.x, 0, f.z, dist + 0.5, -1);
  const d = t >= 0 ? Math.max(0.2, t - 0.7) : dist;
  return V(a.pos.x + f.x * d, a.pos.y, a.pos.z + f.z * d);
}

function addMesh(G: Game, m: THREE.Object3D) {
  G.world.scene.add(m);
  return m;
}
function rm(G: Game, m: THREE.Object3D) {
  G.world.scene.remove(m);
  m.traverse((o) => {
    const me = o as THREE.Mesh;
    if (me.isMesh) {
      me.geometry?.dispose();
      const mat = me.material as THREE.Material | THREE.Material[];
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    }
  });
}

function blast(G: Game, owner: Actor, pos: THREE.Vector3, radius: number, dmg: number, selfDmg = false) {
  for (const t of G.actors) {
    if (!t.alive || t.fx.phase > 0) continue;
    if (t.team === owner.team && !(selfDmg && t === owner)) continue;
    const c = V(t.pos.x, t.pos.y + t.h * 0.5, t.pos.z);
    const d = c.distanceTo(pos);
    if (d > radius + 0.4) continue;
    const dir = c.clone().sub(pos).normalize();
    const tt = G.world.rayWorld(pos.x, pos.y + 0.2, pos.z, dir.x, dir.y, dir.z, d, owner.team);
    if (tt >= 0 && tt < d - 0.3) continue;
    const k = 1 - Math.min(1, d / (radius + 0.4)) * 0.6;
    G.damage(t, dmg * k, owner, { pos: c, from: pos });
    t.vel.addScaledVector(dir, 4 * k);
    t.vel.y = Math.max(t.vel.y, 3 * k);
    if (t.isPlayer) G.shake += 0.12;
  }
}

// ---------------------------------------------------------------- generic grenade
class Grenade implements Effect {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  t = 0;
  bounces = 0;
  done = false;
  constructor(
    private G: Game, public owner: Actor, private color: number, private fuse: number,
    private onFirst: boolean, private detonate: (p: THREE.Vector3) => void,
  ) {
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x222226, emissive: color, emissiveIntensity: 1.6, roughness: 0.4, metalness: 0.6 }),
    );
    const f = G.forward(owner, V(), true);
    const r = V(Math.cos(owner.yaw), 0, -Math.sin(owner.yaw));
    this.pos = G.eye(owner, V()).addScaledVector(f, 0.6).addScaledVector(r, 0.15);
    this.pos.y -= 0.15;
    this.vel = f.clone().multiplyScalar(17).add(V(0, 3.4, 0)).addScaledVector(owner.vel, 0.4);
    addMesh(G, this.mesh);
    this.mesh.position.copy(this.pos);
    audio.play("whoosh", this.pos, 0.6);
  }
  update(dt: number): boolean {
    if (this.done) return false;
    const G = this.G;
    this.t += dt;
    const n = Math.max(1, Math.ceil(dt / 0.016));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vel.y -= 20 * h;
      const step = this.vel.clone().multiplyScalar(h);
      const dist = step.length();
      const dir = step.clone().normalize();
      const out = { nx: 0, ny: 1, nz: 0 };
      const tt = G.world.rayWorld(this.pos.x, this.pos.y, this.pos.z, dir.x, dir.y, dir.z, dist + 0.1, -1, out);
      if (tt >= 0 && tt <= dist + 0.1) {
        const nrm = V(out.nx, out.ny, out.nz);
        this.pos.addScaledVector(dir, Math.max(0, tt - 0.06));
        this.bounces++;
        if (this.onFirst || nrm.y > 0.5 || this.bounces >= 2) { this.explode(); return false; }
        const vn = this.vel.dot(nrm);
        this.vel.addScaledVector(nrm, -(1 + 0.4) * vn);
        this.vel.multiplyScalar(0.8);
        audio.play("click", this.pos, 0.6);
      } else this.pos.add(step);
      // hit actors
      for (const a of G.actors) {
        if (!a.alive || a.team === this.owner.team || a.fx.phase > 0) continue;
        if (Math.abs(a.pos.x - this.pos.x) < 0.55 && Math.abs(a.pos.z - this.pos.z) < 0.55 && this.pos.y > a.pos.y && this.pos.y < a.pos.y + a.h) { this.explode(); return false; }
      }
    }
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.x += dt * 9;
    G.fx.add.spawn(this.pos, V(), 0.12, 0.25, this.color, this.color);
    if (this.t > this.fuse) { this.explode(); return false; }
    return true;
  }
  explode() {
    this.done = true;
    this.detonate(this.pos.clone());
  }
  dispose() {
    rm(this.G, this.mesh);
  }
}

// ---------------------------------------------------------------- zones
function fireZone(G: Game, owner: Actor, pos: THREE.Vector3, radius: number, life: number, dps: number) {
  let t = 0, tick = 0, fl = 0;
  G.addEffect({
    update(dt) {
      t += dt; tick += dt; fl += dt;
      while (fl > 0.04) { fl -= 0.04; for (let i = 0; i < 3; i++) G.fx.flame(pos, radius * 1.7); }
      if (tick >= 0.25) {
        tick = 0;
        for (const e of G.actors) {
          if (!e.alive || e.team === owner.team || e.fx.phase > 0) continue;
          if (Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < radius && Math.abs(e.pos.y - pos.y) < 2.2) {
            e.fx.burn = 0.5;
            G.damage(e, dps * 0.25, owner, { fire: true, from: pos, pos: V(e.pos.x, e.pos.y + 1, e.pos.z) });
          }
        }
      }
      return t < life;
    },
    dispose() {},
  });
}

function gravityWell(G: Game, owner: Actor, pos: THREE.Vector3) {
  let t = 0, tick = 0;
  const life = 5;
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0x9a6bff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  orb.position.set(pos.x, pos.y + 1.2, pos.z);
  addMesh(G, orb);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  orb.add(core);
  audio.play("deploy", pos, 1);
  G.addEffect({
    update(dt) {
      t += dt; tick += dt;
      orb.scale.setScalar(1 + Math.sin(t * 9) * 0.12);
      // spiral particles
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * Math.PI * 2, r = 5 * (0.5 + Math.random() * 0.5);
        const p = V(pos.x + Math.cos(a) * r, pos.y + 0.2 + Math.random() * 2, pos.z + Math.sin(a) * r);
        const v = V(pos.x - p.x, orb.position.y - p.y, pos.z - p.z).multiplyScalar(1.6).add(V(-Math.sin(a) * 3, 0, Math.cos(a) * 3));
        G.fx.add.spawn(p, v, 0.14, 0.7, 0xb08cff, 0x4a2cff);
      }
      for (const e of G.actors) {
        if (!e.alive || e.team === owner.team || e.fx.phase > 0) continue;
        const dx = pos.x - e.pos.x, dz = pos.z - e.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 5.2 && Math.abs(e.pos.y - pos.y) < 3) {
          const pull = 16 * (1 - d / 6);
          e.vel.x += (dx / (d + 0.1)) * pull * dt;
          e.vel.z += (dz / (d + 0.1)) * pull * dt;
          e.fx.slow = 0.4;
          e.slowMul = 0.5;
          if (tick >= 0.25) G.damage(e, 1.6, owner, { from: pos, pos: V(e.pos.x, e.pos.y + 1, e.pos.z), silent: true });
        }
      }
      if (tick >= 0.25) tick = 0;
      return t < life;
    },
    dispose() { rm(G, orb); },
  });
}

// ---------------------------------------------------------------- decoys
function spawnDecoy(G: Game, owner: Actor, angle: number): Actor {
  const def = owner.weapon.def;
  const d = G.createActor(owner.name, "decoy", owner.team, owner.legend, def, def, owner.pos.clone().add(V(0, 0, 0)), owner.yaw);
  d.maxHp = 1; d.hp = 1; d.shield = 0; d.maxShield = 0;
  const f = flatFwd(G, owner);
  const c = Math.cos(angle), s = Math.sin(angle);
  d.dashDir.set(f.x * c - f.z * s, 0, f.x * s + f.z * c).normalize();
  d.yaw = Math.atan2(-d.dashDir.x, -d.dashDir.z);
  d.life = 6.5;
  d.pos.add(d.dashDir.clone().multiplyScalar(0.8));
  d.fx.cloak = 0;
  d.vel.set(0, 0, 0);
  G.fx.burst(d.pos.clone().add(V(0, 1, 0)), owner.legend.accent, 12, 3, 0.1, 0.4);
  return d;
}

// ---------------------------------------------------------------- turret
function spawnTurret(G: Game, owner: Actor) {
  const pos = groundAhead(G, owner, 2.4);
  const legend = owner.legend;
  const t = new Actor("Torreta", "turret", owner.team, legend);
  t.pos.copy(pos);
  t.r = 0.45; t.h = 1.1;
  t.maxHp = 220; t.hp = 220; t.shield = 0; t.maxShield = 0;
  t.weapons = [makeW(WEAPON_MAP.falcon), makeW(WEAPON_MAP.falcon)];
  t.yaw = owner.yaw;
  t.owner = owner;
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.7, roughness: 0.4 });
  const prim = new THREE.MeshStandardMaterial({ color: legend.color, metalness: 0.4, roughness: 0.5 });
  const acc = new THREE.MeshStandardMaterial({ color: legend.accent, emissive: legend.accent, emissiveIntensity: 1.5 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.25, 12), dark);
  base.position.y = 0.125;
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.5, 8), dark);
  leg.position.y = 0.45;
  const head = new THREE.Group();
  head.position.y = 0.85;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.6), prim);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.7, 10), dark);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0.12, 0, -0.55);
  const barrel2 = barrel.clone(); barrel2.position.x = -0.12;
  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.04), acc);
  eye.position.set(0, 0.06, -0.31);
  head.add(body, barrel, barrel2, eye);
  g.add(base, leg, head);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  g.position.copy(pos);
  addMesh(G, g);
  t.obj = g;
  G.actors.push(t);
  G.fx.ring(pos, legend.accent, 2);
  audio.play("deploy", pos, 1);
  t.life = 25;
  let cd = 0, scan = 0;
  let target: Actor | null = null;
  G.addEffect({
    kind: "turret",
    owner,
    update(dt) {
      if (!t.alive) return false;
      t.life -= dt;
      if (t.life <= 0) { G.killActor(t, null); return false; }
      scan -= dt;
      cd -= dt;
      const muz = V(pos.x, pos.y + 0.9, pos.z);
      if (scan <= 0) {
        scan = 0.12;
        let best = 40, bt: Actor | null = null;
        for (const e of G.actors) {
          if (!e.alive || e.team === t.team || e.fx.phase > 0 || e.kind === "dummy" && false) continue;
          if (e.fx.cloak > 0 && e.pos.distanceTo(pos) > 6) continue;
          const c = V(e.pos.x, e.pos.y + e.h * 0.6, e.pos.z);
          const d = c.distanceTo(muz);
          if (d < best && G.los(muz, c, t.team)) { best = d; bt = e; }
        }
        target = bt;
      }
      if (target && target.alive) {
        const c = V(target.pos.x, target.pos.y + target.h * 0.6, target.pos.z);
        const dx = c.x - pos.x, dz = c.z - pos.z;
        const want = Math.atan2(-dx, -dz);
        let df = want - t.yaw;
        while (df > Math.PI) df -= Math.PI * 2;
        while (df < -Math.PI) df += Math.PI * 2;
        t.yaw += Math.sign(df) * Math.min(Math.abs(df), 6 * dt);
        g.rotation.y = t.yaw;
        if (Math.abs(df) < 0.12 && cd <= 0) {
          cd = 0.13;
          const dir = c.clone().sub(muz).normalize();
          dir.x += (Math.random() - 0.5) * 0.03; dir.y += (Math.random() - 0.5) * 0.03; dir.z += (Math.random() - 0.5) * 0.03;
          dir.normalize();
          const hit = G.hitscan(muz, dir, 60, t.team, t);
          const hp = muz.clone().addScaledVector(dir, hit.t);
          G.fx.tracers.spawn(muz.clone().addScaledVector(dir, 0.8), hp, legend.accent, 0.014);
          audio.play("turret", muz, 0.7);
          G.emitSound(pos, t.team, 40);
          if (hit.actor) { G.damage(hit.actor, 7.5, owner, { pos: hp, from: muz }); }
          else if (hit.world) G.fx.impact(hp, V(hit.nx, hit.ny, hit.nz), legend.accent);
        }
      } else target = null;
      return true;
    },
    dispose() {
      if (t.obj) rm(G, t.obj);
      t.obj = null;
      const i = G.actors.indexOf(t);
      if (i >= 0) G.actors.splice(i, 1);
    },
  });
}

// ---------------------------------------------------------------- abilities
export function castAbility(G: Game, a: Actor, slot: "q" | "e" | "x"): boolean {
  switch (a.legend.id) {
    case "blitz": return blitz(G, a, slot);
    case "rook": return rook(G, a, slot);
    case "wisp": return wisp(G, a, slot);
    case "hex": return hex(G, a, slot);
    case "ember": return ember(G, a, slot);
    case "sera": return sera(G, a, slot);
  }
  return false;
}

function blitz(G: Game, a: Actor, slot: "q" | "e" | "x"): boolean {
  if (slot === "q") {
    const w = a.input.wish.clone();
    w.y = 0;
    const dir = w.lengthSq() > 0.05 ? w.normalize() : flatFwd(G, a);
    a.dashDir.copy(dir);
    a.fx.dash = 0.22;
    a.sliding = false;
    if (a.onGround) a.vel.y = 1.5;
    if (a.isPlayer) G.fovKick = 0.12;
    audio.play("dash", a.isPlayer ? undefined : a.pos, 0.9);
    for (let i = 0; i < 14; i++) G.fx.add.spawn(a.pos.clone().add(V((Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 1.2, (Math.random() - 0.5) * 0.5)), dir.clone().multiplyScalar(-4), 0.18, 0.4, 0x35e6ff, 0x1a5aff, 0, 2);
    G.emitSound(a.pos, a.team, 14);
    return true;
  }
  if (slot === "e") {
    const pos = groundAhead(G, a, 2.0);
    const dir = flatFwd(G, a);
    const pad = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.12, 24), new THREE.MeshStandardMaterial({ color: 0x1b2030, metalness: 0.7, roughness: 0.4 }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 8, 32), new THREE.MeshBasicMaterial({ color: 0x35e6ff }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.08;
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.6, 3), new THREE.MeshBasicMaterial({ color: 0x35e6ff, transparent: true, opacity: 0.9 }));
    arrow.rotation.x = -Math.PI / 2; arrow.position.y = 0.12;
    arrow.rotation.z = 0;
    pad.add(base, ring, arrow);
    pad.position.copy(pos);
    pad.position.y += 0.06;
    pad.rotation.y = Math.atan2(-dir.x, -dir.z);
    addMesh(G, pad);
    let t = 0;
    const last = new Map<number, number>();
    audio.play("pad", pos, 1);
    G.fx.ring(pos, 0x35e6ff, 1.2);
    G.addEffect({
      kind: "pad", owner: a,
      update(dt) {
        t += dt;
        ring.scale.setScalar(1 + Math.sin(t * 6) * 0.06);
        arrow.position.y = 0.2 + Math.abs(Math.sin(t * 4)) * 0.2;
        if (Math.random() < dt * 12) G.fx.add.spawn(V(pos.x + (Math.random() - 0.5) * 1.4, pos.y + 0.1, pos.z + (Math.random() - 0.5) * 1.4), V(0, 2.5, 0), 0.1, 0.6, 0x35e6ff, 0x35e6ff);
        for (const e of G.actors) {
          if (!e.alive || e.kind === "turret" || e.kind === "dummy") continue;
          if (Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < 1.15 && Math.abs(e.pos.y - pos.y) < 0.7) {
            const lt = last.get(e.id) ?? -9;
            if (t - lt > 0.7) {
              last.set(e.id, t);
              e.vel.y = 14.5;
              e.vel.x += dir.x * 6;
              e.vel.z += dir.z * 6;
              e.onGround = false;
              e.sliding = false;
              audio.play("launch", pos, 1);
              G.fx.burst(V(pos.x, pos.y + 0.2, pos.z), 0x35e6ff, 16, 5, 0.14, 0.5);
              if (e.isPlayer) { G.fovKick = 0.1; G.vm.jump(); }
            }
          }
        }
        return t < 25;
      },
      dispose() { rm(G, pad); },
    });
    return true;
  }
  // ult
  a.fx.overclock = 10;
  if (a.isPlayer) G.fovKick = 0.1;
  G.fx.ring(a.pos, 0x35e6ff, 3);
  G.fx.burst(a.pos.clone().add(V(0, 1, 0)), 0x35e6ff, 30, 7, 0.16, 0.7);
  return true;
}

function rook(G: Game, a: Actor, slot: "q" | "e" | "x"): boolean {
  if (slot === "q") {
    a.fx.overshield = 20;
    a.shield = Math.min(a.maxShield + 30, a.shield + 60);
    a.fx.resist = 4;
    audio.play("shieldup", a.isPlayer ? undefined : a.pos, 0.9);
    const bub = new THREE.Mesh(new THREE.SphereGeometry(1.1, 18, 14), new THREE.MeshBasicMaterial({ color: 0xffc93a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    addMesh(G, bub);
    let t = 0;
    G.addEffect({
      update(dt) {
        t += dt;
        bub.position.set(a.pos.x, a.pos.y + 0.95, a.pos.z);
        bub.scale.setScalar(1 + t * 0.6);
        (bub.material as THREE.MeshBasicMaterial).opacity = 0.35 * Math.max(0, 1 - t / 0.7);
        return t < 0.7;
      },
      dispose() { rm(G, bub); },
    });
    G.fx.ring(a.pos, 0xffc93a, 1.6);
    return true;
  }
  if (slot === "e") {
    const f = flatFwd(G, a);
    const c = groundAhead(G, a, 4.5);
    const alongZ = Math.abs(f.x) > Math.abs(f.z);
    const long = 6.4, thick = 0.35, hgt = 3.1;
    const box = alongZ
      ? { x0: c.x - thick / 2, x1: c.x + thick / 2, z0: c.z - long / 2, z1: c.z + long / 2, y0: c.y, y1: c.y + hgt }
      : { x0: c.x - long / 2, x1: c.x + long / 2, z0: c.z - thick / 2, z1: c.z + thick / 2, y0: c.y, y1: c.y + hgt };
    const g = new THREE.Group();
    const w = box.x1 - box.x0, h = box.y1 - box.y0, d = box.z1 - box.z0;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: 0xffc93a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ color: 0xfff0a0 }));
    g.add(panel, edges);
    // hex grid lines
    const lines = new THREE.Mesh(new THREE.BoxGeometry(alongZ ? w + 0.02 : long, 0.05, alongZ ? long : d + 0.02), new THREE.MeshBasicMaterial({ color: 0xffd860 }));
    lines.position.y = h * 0.35;
    g.add(lines);
    g.position.set((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2);
    addMesh(G, g);
    const dyn = G.world.addDyn(box, a.team, g);
    audio.play("deploy", c, 1);
    G.fx.ring(c, 0xffc93a, 2);
    let t = 0;
    G.addEffect({
      kind: "wall", owner: a,
      update(dt) {
        t += dt;
        const left = 9 - t;
        (panel.material as THREE.MeshBasicMaterial).opacity = left < 1.2 ? 0.1 + Math.abs(Math.sin(t * 20)) * 0.15 : 0.22 + Math.sin(t * 3) * 0.03;
        lines.position.y = h * (0.5 + 0.45 * Math.sin(t * 1.5));
        if (Math.random() < dt * 8) G.fx.add.spawn(V(box.x0 + Math.random() * w, box.y0 + Math.random() * h, box.z0 + Math.random() * d), V(0, 0.3, 0), 0.1, 0.5, 0xffe08a, 0xffa000);
        return t < 9;
      },
      dispose() { G.world.removeDyn(dyn); rm(G, g); },
    });
    return true;
  }
  spawnTurret(G, a);
  audio.play("ult", a.isPlayer ? undefined : a.pos, 0.6);
  return true;
}

function wisp(G: Game, a: Actor, slot: "q" | "e" | "x"): boolean {
  if (slot === "q") {
    spawnDecoy(G, a, 0);
    audio.play("scan", a.pos, 0.6);
    G.emitSound(a.pos, a.team, 25);
    return true;
  }
  if (slot === "e") {
    a.fx.phase = 2.6;
    a.sliding = false;
    a.input.fire = false;
    audio.play("phase", a.isPlayer ? undefined : a.pos, 1);
    G.fx.ring(a.pos, 0xe14bff, 2);
    G.fx.burst(a.pos.clone().add(V(0, 1, 0)), 0xb04cff, 26, 5, 0.16, 0.7);
    const t0 = G.time;
    G.addEffect({
      update() {
        if (a.fx.phase > 0 && Math.random() < 0.5) G.fx.add.spawn(a.pos.clone().add(V((Math.random() - 0.5) * 0.6, Math.random() * 1.6, (Math.random() - 0.5) * 0.6)), V(0, 0.5, 0), 0.2, 0.5, 0xe14bff, 0x4a1ca0);
        if (a.fx.phase <= 0 && G.time - t0 > 0.2) {
          audio.play("unphase", a.isPlayer ? undefined : a.pos, 0.8);
          G.fx.ring(a.pos, 0xe14bff, 1.6);
          return false;
        }
        return true;
      },
      dispose() {},
    });
    return true;
  }
  const angs = [-0.7, -0.25, 0.25, 0.7];
  for (const ang of angs) spawnDecoy(G, a, ang);
  a.fx.cloak = 4;
  audio.play("ult", a.isPlayer ? undefined : a.pos, 0.7);
  G.fx.ring(a.pos, 0xe14bff, 3);
  return true;
}

function hex(G: Game, a: Actor, slot: "q" | "e" | "x"): boolean {
  if (slot === "q") {
    const R = 45;
    for (const e of G.actors) {
      if (!e.alive || e.team === a.team) continue;
      if (e.pos.distanceTo(a.pos) < R) e.revealUntil[a.team] = Math.max(e.revealUntil[a.team], G.time + 5);
    }
    audio.play("scan", a.isPlayer ? undefined : a.pos, 1);
    let t = 0, step = 0;
    const origin = a.pos.clone();
    G.addEffect({
      update(dt) {
        t += dt; step += dt;
        if (step > 0.04) {
          step = 0;
          const r = (t / 0.7) * R;
          const n = Math.min(60, 16 + Math.floor(r));
          for (let i = 0; i < n; i++) {
            const ang = (i / n) * Math.PI * 2;
            G.fx.add.spawn(V(origin.x + Math.cos(ang) * r, origin.y + 0.15, origin.z + Math.sin(ang) * r), V(0, 0.2, 0), 0.35, 0.18, 0xb6ff3a, 0x2a8a1a);
          }
        }
        return t < 0.7;
      },
      dispose() {},
    });
    return true;
  }
  if (slot === "e") {
    const mine = G.effects.filter((e) => e.kind === "mine" && e.owner === a);
    if (mine.length >= 2) { mine[0].dispose(); G.effects.splice(G.effects.indexOf(mine[0]), 1); }
    const pos = groundAhead(G, a, 1.6);
    const m = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.1, 10), new THREE.MeshStandardMaterial({ color: 0x1c2a22, metalness: 0.7, roughness: 0.4 }));
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0xb6ff3a }));
    led.position.y = 0.09;
    m.add(disc, led);
    m.position.set(pos.x, pos.y + 0.05, pos.z);
    addMesh(G, m);
    audio.play("deploy", pos, 0.7);
    let t = 0;
    G.addEffect({
      kind: "mine", owner: a,
      update(dt) {
        t += dt;
        (led.material as THREE.MeshBasicMaterial).color.setHex(t < 1 ? 0xffaa00 : Math.sin(t * 6) > 0 ? 0xb6ff3a : 0x1c4a10);
        if (t > 1) {
          for (const e of G.actors) {
            if (!e.alive || e.team === a.team || e.fx.phase > 0 || e.kind === "turret") continue;
            if (Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < 1.8 && Math.abs(e.pos.y - pos.y) < 1.3) {
              G.fx.explosion(V(pos.x, pos.y + 0.3, pos.z), 1.2, 0xb6ff3a);
              audio.play("explosion", pos, 0.8);
              e.fx.slow = 4; e.slowMul = 0.45;
              e.revealUntil[a.team] = Math.max(e.revealUntil[a.team], G.time + 5);
              G.damage(e, 25, a, { pos: V(e.pos.x, e.pos.y + 1, e.pos.z), from: pos });
              return false;
            }
          }
        }
        return t < 60;
      },
      dispose() { rm(G, m); },
    });
    return true;
  }
  a.fx.mark = 12;
  audio.play("ult", a.isPlayer ? undefined : a.pos, 0.8);
  G.fx.ring(a.pos, 0xb6ff3a, 4);
  let t = 0, tick = 0;
  G.addEffect({
    update(dt) {
      t += dt; tick += dt;
      if (tick > 0.4) {
        tick = 0;
        for (const e of G.actors) {
          if (!e.alive || e.team === a.team) continue;
          if (e.pos.distanceTo(a.pos) < 90) {
            e.markUntil = G.time + 1;
            e.markTeam = a.team;
            e.revealUntil[a.team] = Math.max(e.revealUntil[a.team], G.time + 1);
          }
        }
      }
      return t < 12 && a.alive;
    },
    dispose() {},
  });
  return true;
}

function ember(G: Game, a: Actor, slot: "q" | "e" | "x"): boolean {
  if (slot === "q") {
    G.addEffect(new Grenade(G, a, 0xff7a1f, 2.0, false, (p) => {
      G.fx.explosion(p, 1.6, 0xff6a1f);
      audio.play("explosion", p, 0.9);
      blast(G, a, p, 3, 14);
      fireZone(G, a, p, 3.8, 6, 16);
    }));
    return true;
  }
  if (slot === "e") {
    const f = flatFwd(G, a);
    const start = V(a.pos.x + f.x * 2.2, a.pos.y, a.pos.z + f.z * 2.2);
    const o = V(a.pos.x, a.pos.y + 0.6, a.pos.z);
    let len = 12;
    const tw = G.world.rayWorld(o.x, o.y, o.z, f.x, 0, f.z, 14.5, -1);
    if (tw >= 0) len = Math.max(2, tw - 2.4);
    const end = V(start.x + f.x * len, a.pos.y, start.z + f.z * len);
    audio.play("fire", start, 1);
    let t = 0, tick = 0, fl = 0;
    G.addEffect({
      kind: "flamewall", owner: a,
      update(dt) {
        t += dt; tick += dt; fl += dt;
        const grow = Math.min(1, t / 0.4);
        while (fl > 0.03) {
          fl -= 0.03;
          for (let i = 0; i < 4; i++) {
            const k = Math.random() * grow;
            const p = start.clone().lerp(end, k);
            G.fx.flame(p, 1.2, 3.2);
          }
        }
        if (tick >= 0.2) {
          tick = 0;
          const ab = end.clone().sub(start);
          const l2 = ab.lengthSq();
          for (const e of G.actors) {
            if (!e.alive || e.team === a.team || e.fx.phase > 0) continue;
            const ap = V(e.pos.x - start.x, 0, e.pos.z - start.z);
            const k = THREE.MathUtils.clamp(ap.dot(ab) / (l2 || 1), 0, grow);
            const cx = start.x + ab.x * k, cz = start.z + ab.z * k;
            if (Math.hypot(e.pos.x - cx, e.pos.z - cz) < 1.5 && Math.abs(e.pos.y - a.pos.y) < 2.4) {
              e.fx.burn = 0.5;
              G.damage(e, 4, a, { fire: true, from: V(cx, a.pos.y, cz), pos: V(e.pos.x, e.pos.y + 1, e.pos.z), silent: true });
            }
          }
        }
        return t < 8;
      },
      dispose() {},
    });
    return true;
  }
  const aim = G.aimRay(a, 100);
  const c = aim.point.clone();
  c.y = Math.max(0, c.y);
  audio.play("ult", a.isPlayer ? undefined : a.pos, 0.8);
  if (a.isPlayer) G.notify("¡Bombardeo en camino!", "#ffa21f");
  let t = 0, acc = 0, ring = 0;
  G.addEffect({
    update(dt) {
      t += dt; acc += dt; ring += dt;
      if (ring > 0.12 && t < 6.5) {
        ring = 0;
        for (let i = 0; i < 24; i++) {
          const ang = (i / 24) * Math.PI * 2;
          G.fx.add.spawn(V(c.x + Math.cos(ang) * 13, c.y + 0.15, c.z + Math.sin(ang) * 13), V(0, 1.5, 0), 0.3, 0.25, 0xff3a1a, 0xff3a1a);
        }
      }
      if (t > 1.5 && t < 6.5) {
        while (acc > 0.17) {
          acc -= 0.17;
          const ang = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 13;
          const p = V(c.x + Math.cos(ang) * r, c.y, c.z + Math.sin(ang) * r);
          G.fx.tracers.spawn(V(p.x + 3, p.y + 45, p.z + 2), p, 0xffa040, 0.09);
          setTimeout(() => {
            if (G.paused) return;
            G.fx.explosion(p, 2.2, 0xff7a1f);
            audio.play("explosion", p, 1);
            blast(G, a, p, 4, 34);
            if (Math.hypot(p.x - G.player.pos.x, p.z - G.player.pos.z) < 22) G.shake += 0.08;
          }, 190);
        }
      }
      return t < 6.6;
    },
    dispose() {},
  });
  return true;
}

function sera(G: Game, a: Actor, slot: "q" | "e" | "x"): boolean {
  if (slot === "q") {
    a.fx.regen = 2.2;
    a.fx.regenRate = 24;
    a.shield = Math.min(a.maxShield, a.shield + 24);
    for (const m of G.actors) {
      if (m === a || !m.alive || m.team !== a.team || m.kind !== "bot" && m.kind !== "player") continue;
      if (m.pos.distanceTo(a.pos) < 6) { m.fx.regen = 2.2; m.fx.regenRate = 20; m.shield = Math.min(m.maxShield, m.shield + 15); }
    }
    audio.play("heal", a.isPlayer ? undefined : a.pos, 0.9);
    G.fx.ring(a.pos, 0x3dffb0, 2);
    G.fx.burst(a.pos.clone().add(V(0, 1, 0)), 0x3dffb0, 20, 3, 0.12, 0.8);
    return true;
  }
  if (slot === "e") {
    G.addEffect(new Grenade(G, a, 0x9a6bff, 2.2, true, (p) => gravityWell(G, a, V(p.x, Math.max(0, p.y - 0.1), p.z))));
    return true;
  }
  // sanctuary
  const pos = a.pos.clone();
  const R = 6.5;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(R, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x3dffb0, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  const ringM = new THREE.Mesh(new THREE.RingGeometry(R - 0.2, R, 48), new THREE.MeshBasicMaterial({ color: 0x9affd8, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  ringM.rotation.x = -Math.PI / 2;
  ringM.position.y = 0.05;
  dome.position.set(pos.x, pos.y, pos.z);
  ringM.position.add(pos);
  addMesh(G, dome); addMesh(G, ringM);
  audio.play("ult", a.isPlayer ? undefined : a.pos, 0.9);
  G.fx.ring(pos, 0x3dffb0, 4);
  let t = 0;
  G.addEffect({
    update(dt) {
      t += dt;
      (dome.material as THREE.MeshBasicMaterial).opacity = 0.1 + Math.sin(t * 2) * 0.03;
      if (Math.random() < dt * 40) {
        const ang = Math.random() * 6.28, r = Math.sqrt(Math.random()) * R;
        G.fx.add.spawn(V(pos.x + Math.cos(ang) * r, pos.y + 0.1, pos.z + Math.sin(ang) * r), V(0, 1.6, 0), 0.14, 1.0, 0x3dffb0, 0x1a8a6a);
      }
      for (const m of G.actors) {
        if (!m.alive || m.team !== a.team || (m.kind !== "bot" && m.kind !== "player")) continue;
        if (Math.hypot(m.pos.x - pos.x, m.pos.z - pos.z) < R && m.pos.y < pos.y + 4) {
          m.fx.sanct = 0.3;
          G.heal(m, 9 * dt, 0);
        }
      }
      return t < 14;
    },
    dispose() { rm(G, dome); rm(G, ringM); },
  });
  return true;
}
