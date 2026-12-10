import * as THREE from "three";
import type { Game } from "./game";
import type { Actor } from "./actor";

interface Mem {
  actor: Actor;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  seen: number; // last time actually seen
  firstSeen: number; // start of current visibility streak
  vis: boolean;
}

const RANGE: Record<string, [number, number]> = {
  hammer: [2, 9], breaker: [3, 12], wasp: [3, 16], hornet: [5, 22], falcon: [10, 36], triad: [12, 40],
  tempest: [15, 45], longbow: [26, 75], halcyon: [38, 95], sidewinder: [6, 26], marshal: [8, 30],
};

type State = "roam" | "combat" | "cover" | "heal" | "investigate" | "hunt";

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const deg = THREE.MathUtils.degToRad;

export class BotBrain {
  // personality
  reaction: number;
  aimSpeed: number;
  aimNoise: number;
  aggression: number;
  headChance: number;
  jumpy: number;
  patience: number;
  seed = Math.random() * 100;

  state: State = "roam";
  mem = new Map<Actor, Mem>();
  target: Actor | null = null;
  targetSince = 0;
  lastSwitch = 0;

  // perception
  percT = Math.random() * 0.1;
  lastSoundCheck = 0;
  investigate: THREE.Vector3 | null = null;
  investigateT = 0;
  hurtT = -99;

  // navigation
  path: THREE.Vector3[] = [];
  pi = 0;
  goal: THREE.Vector3 | null = null;
  repathT = 0;
  stuckT = 0;
  lastPos = new THREE.Vector3();
  checkT = 0;
  waitT = 0;
  goalT = 0;
  intelT = rnd(6, 14);

  // combat
  strafeDir = Math.random() < 0.5 ? -1 : 1;
  strafeT = 0;
  stopT = 0;
  yawV = 0;
  pitchV = 0;
  burstLeft = 0;
  burstPause = 0;
  lastShotSeen = -1;
  clickT = 0;
  fireOn = false;
  crouchT = 0;
  slideCd = 0;
  aimHead = false;
  aimPickT = 0;
  hesitate = 0;
  override: { yaw: number; pitch: number; until: number; then?: () => void } | null = null;
  glanceT = 0;
  glanceYaw = 0;
  coverPos: THREE.Vector3 | null = null;
  coverWait = 0;
  fleeing = false;
  abilT = rnd(1, 3);
  lookYaw = 0;
  jumpT = 0;

  constructor(public G: Game, public a: Actor, public skill: number) {
    const s = skill;
    this.reaction = lerp(0.55, 0.17, s) * rnd(0.85, 1.2);
    this.aimSpeed = lerp(150, 520, s) * rnd(0.9, 1.15);
    this.aimNoise = lerp(3.0, 0.45, s) * rnd(0.8, 1.25);
    this.aggression = THREE.MathUtils.clamp(rnd(0.25, 0.9) + s * 0.1, 0, 1);
    this.headChance = lerp(0.05, 0.4, s);
    this.jumpy = rnd(0, 1) * (0.4 + s * 0.6);
    this.patience = rnd(0.3, 1);
    this.lastPos.copy(a.pos);
  }

  reset() {
    this.mem.clear();
    this.target = null;
    this.state = "roam";
    this.path = [];
    this.goal = null;
    this.coverPos = null;
    this.override = null;
    this.burstLeft = 0;
    this.fireOn = false;
    this.investigate = null;
    this.hesitate = 0;
    this.waitT = rnd(0.2, 1.2);
    this.a.input.fire = false;
    this.lastPos.copy(this.a.pos);
  }

  // ------------------------------------------------------------------ events
  onDamaged(att: Actor | null, amount: number, from?: THREE.Vector3) {
    const G = this.G, a = this.a;
    this.hurtT = G.time;
    // flinch
    a.yaw += deg(rnd(-1.2, 1.2)) * Math.min(3, amount / 12);
    a.pitch += deg(rnd(-0.8, 0.8)) * Math.min(3, amount / 12);
    if (att && att.team !== a.team && att.alive) {
      const m = this.mem.get(att);
      const err = 2 + this.skill * -1.2;
      const p = (from ?? att.pos).clone();
      if (!m) this.mem.set(att, { actor: att, pos: p.add(new THREE.Vector3(rnd(-err, err), 0, rnd(-err, err))), vel: new THREE.Vector3(), seen: G.time - 0.6, firstSeen: G.time, vis: false });
      else if (!m.vis) { m.pos.copy(att.pos).add(new THREE.Vector3(rnd(-err, err), 0, rnd(-err, err))); m.seen = Math.max(m.seen, G.time - 0.7); }
      if (!this.target || !this.mem.get(this.target)?.vis) {
        // turn toward the shooter after a human delay
        const d = att.pos;
        const e = G.eye(a, new THREE.Vector3());
        this.override = { yaw: Math.atan2(-(d.x - e.x), -(d.z - e.z)), pitch: 0, until: G.time + rnd(0.5, 0.9) };
        this.hesitate = Math.max(this.hesitate, rnd(0.05, 0.2));
      }
    }
  }

  // ------------------------------------------------------------------ perception
  private perceive() {
    const G = this.G, a = this.a, now = G.time;
    const eye = G.eye(a, new THREE.Vector3());
    const fwd = new THREE.Vector3(-Math.sin(a.yaw + a.rec.yaw), 0, -Math.cos(a.yaw + a.rec.yaw));
    for (const e of G.actors) {
      if (!e.alive || e.team === a.team || e.fx.phase > 0) continue;
      const to = new THREE.Vector3(e.pos.x - a.pos.x, 0, e.pos.z - a.pos.z);
      const d = to.length();
      let range = 90;
      if (e.fx.cloak > 0) range = 6;
      if (d > range) { this.markUnseen(e); continue; }
      to.normalize();
      const ang = Math.acos(THREE.MathUtils.clamp(fwd.dot(to), -1, 1));
      const inCone = ang < deg(62) || d < 4.5;
      let visible = false;
      if (inCone) {
        const chest = new THREE.Vector3(e.pos.x, e.pos.y + e.h * 0.65, e.pos.z);
        const head = new THREE.Vector3(e.pos.x, e.pos.y + e.h - 0.15, e.pos.z);
        visible = G.los(eye, chest, a.team) || G.los(eye, head, a.team);
      }
      const known = e.revealUntil[a.team] > now;
      let m = this.mem.get(e);
      if (visible) {
        if (!m) {
          m = { actor: e, pos: e.pos.clone(), vel: e.vel.clone(), seen: now, firstSeen: now, vis: true };
          this.mem.set(e, m);
        } else {
          if (!m.vis) m.firstSeen = now;
          m.pos.copy(e.pos); m.vel.copy(e.vel); m.seen = now; m.vis = true;
        }
      } else {
        if (m) m.vis = false;
        if (known && d < 80) {
          if (!m) { m = { actor: e, pos: e.pos.clone(), vel: e.vel.clone(), seen: now - 1, firstSeen: now, vis: false }; this.mem.set(e, m); }
          m.pos.copy(e.pos).add(new THREE.Vector3(rnd(-1.5, 1.5), 0, rnd(-1.5, 1.5)));
          m.seen = Math.max(m.seen, now - 0.8);
        }
      }
    }
    for (const [e, m] of this.mem) {
      if (!e.alive || now - m.seen > 9 || (e.kind === "decoy" && !this.G.actors.includes(e))) this.mem.delete(e);
    }
    // hearing
    for (const s of G.sounds) {
      if (s.t <= this.lastSoundCheck) continue;
      if (s.team === a.team) continue;
      const d = Math.hypot(s.pos.x - a.pos.x, s.pos.z - a.pos.z);
      if (d < s.r * (0.55 + this.skill * 0.45) && d > 2) {
        const e = 4 + d * 0.12;
        const heard = s.pos.clone().add(new THREE.Vector3(rnd(-e, e), 0, rnd(-e, e)));
        if (!this.investigate || now - this.investigateT > 2 || d < this.investigate.distanceTo(a.pos)) {
          this.investigate = heard;
          this.investigateT = now;
        }
      }
    }
    this.lastSoundCheck = now;
    // pick target
    let best: Mem | null = null, bs = 1e9;
    for (const m of this.mem.values()) {
      if (now - m.seen > 1.2) continue;
      const d = m.pos.distanceTo(a.pos);
      let sc = d;
      if (m.actor.isPlayer) sc -= 6;
      if (m.actor === a.lastAttacker) sc -= 10;
      if (m.actor.kind === "turret") sc += 14;
      if (m.actor === this.target) sc -= 8;
      if (!m.vis) sc += 12;
      if (sc < bs) { bs = sc; best = m; }
    }
    if (best && best.actor !== this.target && now - this.lastSwitch > 0.8) {
      this.target = best.actor;
      this.lastSwitch = now;
      this.targetSince = best.firstSeen;
      this.hesitate = Math.max(this.hesitate, rnd(0, 0.15) * (1.2 - this.skill));
    } else if (!best) {
      if (this.target && now - (this.mem.get(this.target)?.seen ?? -99) > 1.2) this.target = null;
    }
  }
  private markUnseen(e: Actor) {
    const m = this.mem.get(e);
    if (m) m.vis = false;
  }

  // ------------------------------------------------------------------ navigation
  private setGoal(p: THREE.Vector3, force = false) {
    const now = this.G.time;
    if (!force && this.goal && this.goal.distanceTo(p) < 2.5 && now < this.repathT) return;
    this.goal = p.clone();
    this.repathT = now + rnd(0.7, 1.4);
    const path = this.G.world.nav.findPath(this.a.pos.x, this.a.pos.z, p.x, p.z);
    this.path = path ?? [];
    this.pi = 0;
  }

  private follow(): { wish: THREE.Vector3; arrived: boolean } {
    const a = this.a;
    const wish = new THREE.Vector3();
    while (this.pi < this.path.length) {
      const wp = this.path[this.pi];
      if (Math.hypot(wp.x - a.pos.x, wp.z - a.pos.z) < 0.9) this.pi++;
      else break;
    }
    if (this.pi >= this.path.length) return { wish, arrived: true };
    const wp = this.path[this.pi];
    wish.set(wp.x - a.pos.x, 0, wp.z - a.pos.z).normalize();
    return { wish, arrived: false };
  }

  private pickRoamGoal(): THREE.Vector3 {
    const G = this.G, a = this.a;
    const r = Math.random();
    const enemies = G.enemiesOf(a).filter((e) => e.kind !== "dummy");
    if (r < 0.34 && enemies.length) {
      const e = enemies[Math.floor(Math.random() * enemies.length)];
      return new THREE.Vector3(e.pos.x + rnd(-14, 14), 0, e.pos.z + rnd(-14, 14));
    }
    if (r < 0.52 && G.mode === "tdm") {
      const allies = G.actors.filter((m) => m !== a && m.alive && m.team === a.team && m.kind === "bot");
      if (allies.length) {
        const m = allies[Math.floor(Math.random() * allies.length)];
        return new THREE.Vector3(m.pos.x + rnd(-7, 7), 0, m.pos.z + rnd(-7, 7));
      }
    }
    const hot = G.layout.hot;
    const h = hot[Math.floor(Math.random() * hot.length)];
    return new THREE.Vector3(h.x + rnd(-5, 5), 0, h.y + rnd(-5, 5));
  }

  private findCover(threat: THREE.Vector3): THREE.Vector3 | null {
    const G = this.G, a = this.a;
    const nav = G.world.nav;
    const tEye = new THREE.Vector3(threat.x, 1.6, threat.z);
    let best: THREE.Vector3 | null = null, bd = 1e9;
    for (let i = 0; i < 30; i++) {
      const ang = Math.random() * Math.PI * 2, r = rnd(3, 15);
      const x = a.pos.x + Math.cos(ang) * r, z = a.pos.z + Math.sin(ang) * r;
      if (!nav.walkable(x, z)) continue;
      const head = new THREE.Vector3(x, 1.35, z);
      if (G.los(tEye, head, a.team)) continue;
      const feet = new THREE.Vector3(x, 0.6, z);
      if (G.los(tEye, feet, a.team) && false) continue;
      const away = Math.hypot(x - threat.x, z - threat.z) - Math.hypot(a.pos.x - threat.x, a.pos.z - threat.z);
      const d = r + (away < 0 ? 8 : 0);
      if (d < bd) { bd = d; best = new THREE.Vector3(x, 0, z); }
    }
    return best;
  }

  // ------------------------------------------------------------------ main update
  update(dt: number) {
    const G = this.G, a = this.a, now = G.time;
    const inp = a.input;
    this.percT -= dt;
    if (this.percT <= 0) { this.percT = rnd(0.09, 0.15); this.perceive(); }

    const tm = this.target ? this.mem.get(this.target) : undefined;
    const targetVisible = !!(tm && tm.vis && this.target && this.target.alive && now - tm.seen < 0.35);
    const targetKnown = !!(tm && now - tm.seen < 7);
    const total = (a.hp + a.shield) / (a.maxHp + a.maxShield);
    this.coverWait = Math.max(0, this.coverWait - dt);
    this.waitT = Math.max(0, this.waitT - dt);
    this.hesitate = Math.max(0, this.hesitate - dt);
    this.slideCd = Math.max(0, this.slideCd - dt);

    // ---- state selection
    const retreatAt = lerp(0.5, 0.2, this.aggression);
    if (a.healT > 0 && !targetVisible) this.state = "heal";
    else if (targetVisible) {
      if (total < retreatAt && this.state !== "cover" && Math.random() < dt * 3 && !this.fleeing) {
        const th = tm!.pos;
        const c = this.findCover(th);
        if (c) { this.coverPos = c; this.state = "cover"; this.fleeing = true; this.setGoal(c, true); this.coverWait = rnd(2.5, 4.5); }
        else this.state = "combat";
      } else if (this.state !== "cover") this.state = "combat";
      else if (this.coverPos && Math.hypot(this.coverPos.x - a.pos.x, this.coverPos.z - a.pos.z) < 1.2 && this.coverWait <= 0) { this.state = "combat"; this.fleeing = false; }
    } else if (this.state === "cover") {
      const reached = this.coverPos && Math.hypot(this.coverPos.x - a.pos.x, this.coverPos.z - a.pos.z) < 1.3;
      if (reached && this.coverWait <= 0) { this.state = targetKnown ? "hunt" : "roam"; this.fleeing = false; }
    } else if (total < 0.6 && !targetKnown && a.healCd <= 0 && this.state !== "heal") {
      this.state = "heal";
    } else if (this.state === "heal" && a.healT <= 0 && (total > 0.9 || a.healCd > 0)) {
      this.state = "roam";
    } else if (targetKnown && this.state !== "heal") {
      this.state = "hunt";
    } else if (this.investigate && now - this.investigateT < 6 && this.state !== "heal") {
      this.state = "investigate";
    } else if (this.state !== "heal") this.state = "roam";
    if (this.state === "combat" && !targetVisible) this.state = targetKnown ? "hunt" : "roam";

    // ---- clear outputs
    let wish = new THREE.Vector3();
    let sprint = false, crouch = false, jump = false, ads = false;
    let lookAt: THREE.Vector3 | null = null; // world point to look at
    let shootPoint: THREE.Vector3 | null = null;

    const w = a.weapon.def;
    const [rmin, rmax] = RANGE[w.id] ?? [8, 30];

    switch (this.state) {
      case "combat": {
        const t = this.target!;
        const d = Math.hypot(t.pos.x - a.pos.x, t.pos.z - a.pos.z);
        const to = new THREE.Vector3(t.pos.x - a.pos.x, 0, t.pos.z - a.pos.z).normalize();
        const right = new THREE.Vector3(-to.z, 0, to.x);
        this.strafeT -= dt;
        this.stopT = Math.max(0, this.stopT - dt);
        if (this.strafeT <= 0) {
          this.strafeT = rnd(0.35, 1.35) * (1.2 - this.skill * 0.4);
          if (Math.random() < 0.7) this.strafeDir *= -1;
          if (Math.random() < 0.12 + (1 - this.aggression) * 0.1) this.stopT = rnd(0.12, 0.3);
        }
        const reacted = now - this.targetSince > this.reaction + this.hesitate;
        const sniperish = w.id === "halcyon" || w.id === "longbow";
        if (!reacted) {
          // freeze & orient (surprised)
          wish.set(0, 0, 0);
        } else if (d > rmax * 1.15) {
          wish.copy(to).addScaledVector(right, this.strafeDir * 0.35).normalize();
          sprint = d > rmax * 1.6 && this.aggression > 0.4;
          if (G.world.nav && !G.los(G.eye(a, new THREE.Vector3()), G.eye(t, new THREE.Vector3()), a.team)) { this.setGoal(t.pos); const f = this.follow(); if (!f.arrived) wish.copy(f.wish); }
        } else if (d < rmin * 0.85 && w.id !== "hammer") {
          wish.copy(to).multiplyScalar(-0.75).addScaledVector(right, this.strafeDir * 0.8).normalize();
        } else {
          wish.copy(right).multiplyScalar(this.strafeDir);
          const pref = (rmin + rmax) * 0.5;
          if (d > pref * 1.2) wish.addScaledVector(to, 0.35);
          else if (d < pref * 0.8) wish.addScaledVector(to, -0.35);
          if (w.id === "hammer" || w.id === "breaker") wish.addScaledVector(to, 0.9);
          wish.normalize();
          if (this.stopT > 0 || (sniperish && d > 20)) wish.multiplyScalar(this.stopT > 0 ? 0 : 0.0);
        }
        // counter-strafe right before long shots
        if (this.fireOn && d > 16 && !sniperish && Math.random() < dt * 1.5) this.stopT = Math.max(this.stopT, 0.16);
        // avoid walking into walls
        if (wish.lengthSq() > 0.01) {
          const nx = a.pos.x + wish.x * 1.2, nz = a.pos.z + wish.z * 1.2;
          if (!G.world.nav.walkable(nx, nz)) { this.strafeDir *= -1; wish.negate(); if (!G.world.nav.walkable(a.pos.x + wish.x * 1.2, a.pos.z + wish.z * 1.2)) wish.set(0, 0, 0); }
        }
        // crouching / sliding / jumping
        this.crouchT -= dt;
        if (this.crouchT <= 0) {
          this.crouchT = rnd(0.6, 2.2);
          crouch = false;
          this.crouchFlag = (d > 22 && (sniperish || w.id === "tempest") && Math.random() < 0.6) || (Math.random() < 0.08 && d < 18);
        }
        crouch = this.crouchFlag;
        if (a.sprinting && this.slideCd <= 0 && d > 8 && d < 26 && Math.hypot(a.vel.x, a.vel.z) > 6.4 && Math.random() < 0.5 * this.aggression) { crouch = true; this.slideCd = rnd(5, 10); }
        this.jumpT -= dt;
        if (this.jumpT <= 0) { this.jumpT = rnd(0.8, 2.5); if (a.onGround && d < 22 && Math.random() < this.jumpy * 0.5 && reacted) jump = true; }
        ads = reacted && d > 12 && w.id !== "hammer" && w.id !== "breaker" && w.id !== "wasp";
        if (sniperish) ads = reacted;
        lookAt = t.pos;
        shootPoint = t.pos;
        break;
      }
      case "cover": {
        const c = this.coverPos;
        if (c) {
          const atCover = Math.hypot(c.x - a.pos.x, c.z - a.pos.z) < 1.1;
          if (!atCover) {
            this.setGoal(c);
            const f = this.follow();
            wish.copy(f.wish);
            sprint = true;
          } else {
            crouch = true;
            if (a.healCd <= 0 && (a.hp < a.maxHp || a.shield < a.maxShield * 0.6) && a.healT <= 0) G.useHeal(a);
            if (a.weapon.ammo < a.weapon.def.mag * 0.7) inp.reload = true;
          }
        }
        if (tm) lookAt = tm.pos;
        break;
      }
      case "heal": {
        crouch = true;
        if (a.healT <= 0 && a.healCd <= 0) G.useHeal(a);
        if (a.healT <= 0 && a.healCd > 0) this.state = "roam";
        if (this.investigate) lookAt = this.investigate;
        break;
      }
      case "hunt": {
        const m = tm ?? (this.target ? this.mem.get(this.target) : undefined);
        if (m) {
          this.setGoal(m.pos);
          const f = this.follow();
          wish.copy(f.wish);
          const d = Math.hypot(m.pos.x - a.pos.x, m.pos.z - a.pos.z);
          sprint = d > 18 && this.aggression > 0.35;
          crouch = false;
          if (f.arrived || d < 3) { m.seen -= dt * 3; this.waitT = Math.max(this.waitT, 0.3); wish.set(0, 0, 0); this.glance(dt); lookAt = null; }
          // slow cautious approach near last known position
          if (d < 14 && this.aggression < 0.6) sprint = false;
        }
        break;
      }
      case "investigate": {
        if (this.investigate) {
          this.setGoal(this.investigate);
          const f = this.follow();
          wish.copy(f.wish);
          sprint = this.aggression > 0.5;
          if (f.arrived) { this.investigate = null; this.waitT = rnd(0.5, 1.5); }
        }
        break;
      }
      default: {
        // roam
        this.intelT -= dt;
        if (this.intelT <= 0 && G.mode === "tdm") { this.intelT = rnd(10, 18); this.goal = null; this.waitT = 0; }
        if (this.waitT > 0) { this.glance(dt); break; }
        if (!this.goal || this.pi >= this.path.length && this.path.length > 0 || Math.hypot(this.goal.x - a.pos.x, this.goal.z - a.pos.z) < 2 || now - this.goalT > 25) {
          if (this.goal && Math.hypot(this.goal.x - a.pos.x, this.goal.z - a.pos.z) < 2.5) this.waitT = rnd(0.2, 1.6);
          this.goalT = now;
          this.setGoal(this.pickRoamGoal(), true);
          if (!this.path.length) { this.goal = null; this.waitT = 0.3; }
        }
        const f = this.follow();
        wish.copy(f.wish);
        sprint = true;
        if (f.arrived) { this.goal = null; }
        if (a.weapon.ammo < a.weapon.def.mag * 0.55 && !a.weapon.reloading) inp.reload = true;
        if ((a.hp < a.maxHp * 0.75 || a.shield < a.maxShield * 0.4) && a.healCd <= 0 && Math.random() < dt * 0.5) this.state = "heal";
      }
    }

    // ---- stuck detection
    this.checkT += dt;
    if (this.checkT > 0.5) {
      const moved = Math.hypot(a.pos.x - this.lastPos.x, a.pos.z - this.lastPos.z);
      if (wish.lengthSq() > 0.2 && moved < 0.35 * (a.sprinting ? 1.6 : 1) * 0.5 && a.alive) {
        this.stuckT++;
        if (this.stuckT >= 2) { jump = true; this.goal = null; this.strafeDir *= -1; if (this.stuckT >= 3) { this.setGoal(this.pickRoamGoal(), true); this.stuckT = 0; } }
      } else this.stuckT = 0;
      this.lastPos.copy(a.pos);
      this.checkT = 0;
    }
    // ally separation
    for (const m of G.actors) {
      if (m === a || !m.alive || m.team !== a.team || m.kind === "decoy") continue;
      const dx = a.pos.x - m.pos.x, dz = a.pos.z - m.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.5 && d > 0.01) { wish.x += (dx / d) * 0.5; wish.z += (dz / d) * 0.5; }
    }
    if (wish.lengthSq() > 1) wish.normalize();

    // ---- aiming
    this.aim(dt, lookAt, shootPoint, targetVisible, wish);

    // ---- firing
    this.fireControl(dt, targetVisible, tm);

    // ---- abilities
    this.abilities(dt, targetVisible, tm, total);

    // ---- reload / swap logic
    const ws = a.weapon;
    if (!targetVisible && ws.ammo < ws.def.mag * 0.5 && !ws.reloading && this.state !== "combat") inp.reload = true;
    if (targetVisible && ws.ammo === 0 && ws.def.reload > 1.6 && a.weapons[1 - a.cur].ammo > 2 && this.target && a.pos.distanceTo(this.target.pos) < 22) G.switchWeapon(a, 1 - a.cur);
    if (!targetVisible && a.cur === 1 && a.weapons[0].ammo > 0 && this.state !== "combat") G.switchWeapon(a, 0);

    inp.wish.copy(wish);
    inp.sprint = sprint;
    inp.crouch = crouch;
    inp.jump = jump;
    inp.ads = ads && !a.sprinting;
    inp.heal = false;
    if (!targetVisible && this.state !== "combat") { /* idle */ }
    void now;
  }
  crouchFlag = false;

  private glance(dt: number) {
    this.glanceT -= dt;
    if (this.glanceT <= 0) {
      this.glanceT = rnd(0.5, 1.6);
      this.glanceYaw = rnd(-1.1, 1.1);
    }
  }

  // aim controller: spring-damper toward desired angles with human noise
  private aim(dt: number, lookAt: THREE.Vector3 | null, shootPoint: THREE.Vector3 | null, vis: boolean, wish: THREE.Vector3) {
    const G = this.G, a = this.a, now = G.time;
    let dyaw: number, dpitch: number;
    const eye = G.eye(a, new THREE.Vector3());
    const viewYaw = a.yaw + a.rec.yaw, viewPitch = a.pitch + a.rec.pitch;
    let noiseScale = 0.35;
    if (this.override && now < this.override.until) {
      dyaw = wrap(this.override.yaw - viewYaw);
      dpitch = this.override.pitch - viewPitch;
      if (Math.abs(dyaw) < deg(4) && Math.abs(dpitch) < deg(5) && this.override.then) { const f = this.override.then; this.override.then = undefined; f(); }
    } else {
      this.override = null;
      if (shootPoint && this.target) {
        const t = this.target;
        this.aimPickT -= dt;
        if (this.aimPickT <= 0) { this.aimPickT = rnd(0.4, 1.0); this.aimHead = Math.random() < this.headChance; }
        const d = Math.hypot(t.pos.x - a.pos.x, t.pos.z - a.pos.z);
        const hgt = this.aimHead ? t.h - 0.2 : t.h * (0.6 + 0.1 * Math.sin(this.seed + now));
        // slight lead based on velocity (humans partly predict)
        const lead = Math.min(0.12, d / 400) * (0.3 + this.skill * 0.6);
        const px = t.pos.x + t.vel.x * lead, pz = t.pos.z + t.vel.z * lead, py = t.pos.y + hgt;
        const dx = px - eye.x, dy = py - eye.y, dz = pz - eye.z;
        dyaw = wrap(Math.atan2(-dx, -dz) - viewYaw);
        dpitch = Math.atan2(dy, Math.hypot(dx, dz)) - viewPitch;
        noiseScale = 1;
        // target's lateral speed adds tracking error
        const lat = Math.abs((t.vel.x * dz - t.vel.z * dx) / (Math.hypot(dx, dz) || 1));
        noiseScale += Math.min(1.5, lat / 6) * (1.2 - this.skill * 0.6) + d / 90;
      } else if (lookAt) {
        const dx = lookAt.x - eye.x, dz = lookAt.z - eye.z;
        dyaw = wrap(Math.atan2(-dx, -dz) - viewYaw);
        dpitch = Math.atan2(lookAt.y + 1.2 - eye.y, Math.hypot(dx, dz)) - viewPitch;
      } else {
        // look along travel direction (or glance)
        const base = wish.lengthSq() > 0.05 ? Math.atan2(-wish.x, -wish.z) : (this.lookYaw || a.yaw);
        const target = wish.lengthSq() > 0.05 ? base + this.glanceYaw * 0.4 * (this.glanceT > 0 ? 1 : 0) : base + this.glanceYaw;
        this.lookYaw = base;
        dyaw = wrap(target - viewYaw);
        dpitch = -viewPitch * 0.8 + deg(-2);
        // look at likely threat direction during hunt/investigate
        if (this.investigate && (this.state === "investigate")) {
          const dx = this.investigate.x - eye.x, dz = this.investigate.z - eye.z;
          dyaw = wrap(Math.atan2(-dx, -dz) - viewYaw);
        }
        this.glance(dt);
      }
    }
    // human noise
    const n1 = Math.sin(now * 2.3 + this.seed) * 0.5 + Math.sin(now * 4.1 + this.seed * 2) * 0.3 + Math.sin(now * 7.7 + this.seed * 3) * 0.2;
    const n2 = Math.sin(now * 2.9 + this.seed * 1.7) * 0.5 + Math.sin(now * 5.3 + this.seed * 0.6) * 0.3 + Math.sin(now * 8.9 + this.seed * 2.2) * 0.2;
    const noiseDeg = this.aimNoise * noiseScale;
    dyaw += deg(n1 * noiseDeg);
    dpitch += deg(n2 * noiseDeg * 0.7);
    // underdamped spring (small overshoot like a flick)
    const kp = 190 + this.skill * 120, kd = 2 * Math.sqrt(kp) * 0.72;
    this.yawV += (dyaw * kp - this.yawV * kd) * dt;
    this.pitchV += (dpitch * kp - this.pitchV * kd) * dt;
    const lim = deg(this.aimSpeed) * (this.state === "combat" ? 1 : 0.55);
    this.yawV = THREE.MathUtils.clamp(this.yawV, -lim, lim);
    this.pitchV = THREE.MathUtils.clamp(this.pitchV, -lim * 0.8, lim * 0.8);
    a.yaw += this.yawV * dt;
    a.pitch = THREE.MathUtils.clamp(a.pitch + this.pitchV * dt, -1.3, 1.3);
    // recoil recovery when not shooting
    if (now - a.weapon.lastShot > 0.14) {
      const r = 1 - Math.exp(-dt * 7);
      a.rec.pitch -= a.rec.pitch * r;
      a.rec.yaw -= a.rec.yaw * r;
    }
    this.aimErrDeg = THREE.MathUtils.radToDeg(Math.hypot(dyaw * Math.cos(viewPitch), dpitch));
    void vis;
  }
  aimErrDeg = 99;

  private fireControl(dt: number, vis: boolean, tm: Mem | undefined) {
    const G = this.G, a = this.a, now = G.time;
    const inp = a.input;
    const w = a.weapon;
    const def = w.def;
    let want = false;
    if (this.state === "combat" && vis && this.target && tm) {
      const t = this.target;
      const d = a.pos.distanceTo(t.pos);
      const reacted = now - this.targetSince > this.reaction + this.hesitate;
      const tol = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.atan(0.42 / Math.max(1, d))), 0.7, 9) * (def.pellets > 1 ? 2 : 1);
      const inRange = d < (RANGE[def.id]?.[1] ?? 40) * 1.5 + 10;
      const still = Math.hypot(a.vel.x, a.vel.z) < 1.6;
      const needStill = def.id === "halcyon" || def.id === "longbow" ? d > 18 : false;
      const wantAds = a.adsAmt > 0.5 || !(inp.ads);
      want = reacted && this.aimErrDeg < tol && inRange && w.ammo > 0 && !w.reloading && a.swapT <= 0 && !a.sprinting && (!needStill || still) && (def.id !== "halcyon" || a.adsAmt > 0.85) && wantAds;
      // warn wisp players
      if (want && t.isPlayer && d < 50) t.alertUntil = now + 0.35;
      else if (vis && t.isPlayer && this.aimErrDeg < tol * 3 && d < 50 && reacted) t.alertUntil = now + 0.25;
      this.dist = d;
    }
    if (!want) {
      this.fireOn = false;
      inp.fire = false;
      if (this.burstLeft > 0 && !vis) this.burstLeft = 0;
      this.clickT = Math.max(0, this.clickT - dt);
      this.burstPause = Math.max(0, this.burstPause - dt);
      return;
    }
    // track shots fired
    if (w.lastShot !== this.lastShotSeen) {
      this.lastShotSeen = w.lastShot;
      if (def.mode === "auto") this.burstLeft--;
    }
    const d = this.dist;
    if (def.mode === "auto") {
      this.burstPause = Math.max(0, this.burstPause - dt);
      if (this.burstPause > 0) { inp.fire = false; this.fireOn = false; return; }
      if (this.burstLeft <= 0) {
        if (this.fireOn) {
          this.fireOn = false;
          inp.fire = false;
          this.burstPause = d < 10 ? rnd(0.08, 0.25) : rnd(0.15, 0.55) * (1.4 - this.skill * 0.6);
          this.burstLeft = 0;
          return;
        }
        const base = d < 10 ? rnd(8, 22) : d < 25 ? rnd(5, 12) : rnd(3, 7);
        this.burstLeft = Math.round(base * (0.8 + this.skill * 0.5));
      }
      this.fireOn = true;
      inp.fire = true;
    } else {
      // semi / pump / bolt / burst: pulse the trigger
      this.clickT -= dt;
      if (inp.fire) { inp.fire = false; this.fireOn = false; return; }
      if (this.clickT <= 0) {
        inp.fire = true;
        this.fireOn = true;
        const human = Math.max(0.12, rnd(0.11, 0.3) * (1.3 - this.skill * 0.7) + (d > 30 ? 0.12 : 0));
        this.clickT = Math.max(60 / def.rpm, human) + (def.mode === "burst" ? def.burstGap + 0.2 : 0);
        if (def.mode === "bolt") this.clickT = 60 / def.rpm + 0.1;
      }
    }
  }
  dist = 20;

  private abilities(dt: number, vis: boolean, tm: Mem | undefined, total: number) {
    const G = this.G, a = this.a, now = G.time;
    this.abilT -= dt;
    if (this.abilT > 0 || a.fx.phase > 0 || this.override) return;
    this.abilT = rnd(0.35, 0.8);
    const id = a.legend.id;
    const d = tm && this.target ? a.pos.distanceTo(this.target.pos) : 999;
    const fighting = vis && this.state === "combat";
    const cast = (s: "q" | "e" | "x") => G.tryAbility(a, s);
    const ready = (s: "q" | "e") => a.cd[s] <= 0;
    const lob = (p: THREE.Vector3, slot: "q" | "e", range = 14): boolean => {
      const eye = G.eye(a, new THREE.Vector3());
      const dx = p.x - eye.x, dz = p.z - eye.z;
      const D = Math.hypot(dx, dz);
      if (D > range || D < 4) return false;
      const th = 0.5 * Math.asin(Math.min(1, (20 * D) / (17.3 * 17.3)));
      const pitch = th - deg(11) + Math.atan2(0.4, D) * 0.0;
      this.override = { yaw: Math.atan2(-dx, -dz), pitch: Math.max(deg(-10), pitch), until: now + 0.8, then: () => { cast(slot); } };
      return true;
    };
    switch (id) {
      case "blitz":
        if (ready("q") && fighting && d > 22 && this.aggression > 0.45 && Math.random() < 0.5) { a.input.wish.copy(new THREE.Vector3(-Math.sin(a.yaw), 0, -Math.cos(a.yaw))); cast("q"); }
        else if (ready("q") && this.state === "cover" && Math.random() < 0.4) cast("q");
        else if (ready("e") && (this.state === "roam" || this.state === "hunt") && this.goal && this.goal.distanceTo(a.pos) > 25 && Math.random() < 0.3) cast("e");
        else if (a.ult >= 1 && fighting && d < 32) cast("x");
        break;
      case "rook":
        if (ready("q") && fighting && total < 0.7 && a.shield < a.maxShield * 0.5) cast("q");
        else if (ready("e") && fighting && d > 7 && d < 38 && total < 0.9 && Math.random() < 0.5) cast("e");
        else if (a.ult >= 1 && (fighting || this.state === "hunt") && d < 36) cast("x");
        break;
      case "wisp":
        if (ready("q") && fighting && d > 9 && Math.random() < 0.4) cast("q");
        else if (ready("e") && fighting && total < 0.45) cast("e");
        else if (a.ult >= 1 && fighting && d < 40) cast("x");
        break;
      case "hex":
        if (ready("q") && !vis && (this.state === "hunt" || this.state === "roam") && Math.random() < 0.6) cast("q");
        else if (ready("e") && (this.state === "cover" || this.state === "hunt" || (this.state === "roam" && Math.random() < 0.1))) cast("e");
        else if (a.ult >= 1 && (fighting || this.state === "hunt")) cast("x");
        break;
      case "ember":
        if (ready("q") && tm && now - tm.seen < 4 && !fighting) { lob(tm.pos, "q"); }
        else if (ready("q") && fighting && d > 6 && d < 14 && Math.random() < 0.35) lob(tm!.pos, "q");
        else if (ready("e") && fighting && d < 16 && d > 5 && Math.random() < 0.4) cast("e");
        else if (a.ult >= 1 && tm && now - tm.seen < 3 && d > 14 && d < 70) {
          const eye = G.eye(a, new THREE.Vector3());
          const dx = tm.pos.x - eye.x, dz = tm.pos.z - eye.z, D = Math.hypot(dx, dz);
          this.override = { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(-eye.y, D), until: now + 0.9, then: () => { cast("x"); } };
        }
        break;
      case "sera":
        if (ready("q") && total < 0.6) cast("q");
        else if (ready("e") && fighting && d > 5 && d < 13 && Math.random() < 0.4) lob(tm!.pos, "e");
        else if (a.ult >= 1 && (fighting || total < 0.7) && vis) cast("x");
        break;
    }
  }
}
