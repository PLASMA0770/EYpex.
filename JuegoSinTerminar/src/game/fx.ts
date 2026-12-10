import * as THREE from "three";

interface P {
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  max: number;
  size: number;
  grow: number;
  grav: number;
  drag: number;
  c0: THREE.Color;
  c1: THREE.Color;
}

const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Instanced billboard particle system */
export class Particles {
  mesh: THREE.InstancedMesh;
  list: P[] = [];
  cursor = 0;
  constructor(scene: THREE.Scene, public max: number, additive: boolean, map?: THREE.Texture) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      map: map ?? null,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: true,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.renderOrder = 5;
    for (let i = 0; i < max; i++) {
      this.list.push({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, max: 1, size: 0, grow: 0, grav: 0, drag: 0, c0: new THREE.Color(), c1: new THREE.Color() });
      this.mesh.setColorAt(i, _c.set(0x000000));
      _m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, _m);
    }
    scene.add(this.mesh);
  }

  spawn(pos: THREE.Vector3, vel: THREE.Vector3, size: number, life: number, c0: number, c1: number = c0, grav = 0, drag = 0, grow = 0) {
    const p = this.list[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    p.alive = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.size = size;
    p.life = life;
    p.max = life;
    p.grav = grav;
    p.drag = drag;
    p.grow = grow;
    p.c0.set(c0);
    p.c1.set(c1);
  }

  update(dt: number, camQ: THREE.Quaternion) {
    for (let i = 0; i < this.max; i++) {
      const p = this.list[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        _m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, _m);
        continue;
      }
      p.vel.y -= p.grav * dt;
      if (p.drag > 0) p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.pos.addScaledVector(p.vel, dt);
      const k = 1 - p.life / p.max;
      const sz = Math.max(0.001, p.size * (1 + p.grow * k) * (1 - k * k * (p.grow > 0 ? 0.4 : 0.9)));
      _s.set(sz, sz, sz);
      _m.compose(p.pos, camQ, _s);
      this.mesh.setMatrixAt(i, _m);
      _c.copy(p.c0).lerp(p.c1, k);
      // fade through darkening (additive) / fade to transparent handled via color for additive
      const fade = 1 - k * k;
      _c.multiplyScalar(fade);
      this.mesh.setColorAt(i, _c);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export function softTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.35, "rgba(255,255,255,0.6)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Tracer {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  dir: THREE.Vector3;
  dist: number;
  t: number;
  speed: number;
  len: number;
  active: boolean;
}

export class Tracers {
  pool: Tracer[] = [];
  constructor(scene: THREE.Scene, n = 40) {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, -0.5);
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.pool.push({ mesh, from: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 0, t: 0, speed: 260, len: 5, active: false });
    }
  }
  spawn(from: THREE.Vector3, to: THREE.Vector3, color: number, thick = 0.012) {
    const t = this.pool.find((p) => !p.active);
    if (!t) return;
    t.active = true;
    t.from.copy(from);
    t.dir.subVectors(to, from);
    t.dist = t.dir.length();
    t.dir.normalize();
    t.t = 0;
    t.speed = 240 + Math.random() * 60;
    t.len = 4 + Math.random() * 3;
    (t.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    t.mesh.scale.set(thick, thick, 1);
    t.mesh.visible = true;
  }
  update(dt: number) {
    for (const t of this.pool) {
      if (!t.active) continue;
      t.t += dt;
      const head = t.speed * t.t;
      const tail = Math.max(0, head - t.len);
      if (tail >= t.dist) {
        t.active = false;
        t.mesh.visible = false;
        continue;
      }
      const h = Math.min(head, t.dist);
      t.mesh.position.copy(t.from).addScaledVector(t.dir, h);
      t.mesh.lookAt(t.mesh.position.clone().add(t.dir));
      t.mesh.scale.z = Math.max(0.01, h - tail);
    }
  }
}

export class Decals {
  pool: THREE.Mesh[] = [];
  life: number[] = [];
  cursor = 0;
  constructor(scene: THREE.Scene, n = 64) {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, "rgba(0,0,0,0.9)");
    gr.addColorStop(0.4, "rgba(10,10,10,0.7)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      scene.add(m);
      this.pool.push(m);
      this.life.push(0);
    }
  }
  add(pos: THREE.Vector3, normal: THREE.Vector3, size = 0.12) {
    const m = this.pool[this.cursor];
    this.life[this.cursor] = 14;
    this.cursor = (this.cursor + 1) % this.pool.length;
    m.visible = true;
    m.position.copy(pos).addScaledVector(normal, 0.012);
    m.lookAt(pos.clone().add(normal));
    m.rotateZ(Math.random() * 6.28);
    m.scale.setScalar(size * (0.8 + Math.random() * 0.5));
  }
  update(dt: number) {
    for (let i = 0; i < this.pool.length; i++) {
      if (this.life[i] > 0) {
        this.life[i] -= dt;
        if (this.life[i] <= 0) this.pool[i].visible = false;
      }
    }
  }
}

export class FX {
  add: Particles;
  smoke: Particles;
  tracers: Tracers;
  decals: Decals;
  constructor(public scene: THREE.Scene) {
    const tex = softTexture();
    this.add = new Particles(scene, 900, true, tex);
    this.smoke = new Particles(scene, 300, false, tex);
    this.tracers = new Tracers(scene);
    this.decals = new Decals(scene);
  }
  update(dt: number, camQ: THREE.Quaternion) {
    this.add.update(dt, camQ);
    this.smoke.update(dt, camQ);
    this.tracers.update(dt);
    this.decals.update(dt);
  }

  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();

  impact(pos: THREE.Vector3, normal: THREE.Vector3, color = 0xffc27a) {
    for (let i = 0; i < 6; i++) {
      this.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3).addScaledVector(normal, 3 + Math.random() * 3);
      this.add.spawn(pos, this.v, 0.05, 0.25 + Math.random() * 0.2, color, 0xff4a10, 9, 1);
    }
    for (let i = 0; i < 2; i++) {
      this.v.set(Math.random() - 0.5, Math.random() * 0.5, Math.random() - 0.5).multiplyScalar(0.8).addScaledVector(normal, 0.8);
      this.smoke.spawn(pos, this.v, 0.18, 0.5 + Math.random() * 0.3, 0x6b6660, 0x2e2b28, -0.2, 2, 1.5);
    }
  }

  blood(pos: THREE.Vector3, normal: THREE.Vector3, color: number) {
    for (let i = 0; i < 7; i++) {
      this.v.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).multiplyScalar(2.5).addScaledVector(normal, 1.5);
      this.add.spawn(pos, this.v, 0.06, 0.3 + Math.random() * 0.2, color, 0x000000, 8, 1);
    }
  }

  explosion(pos: THREE.Vector3, radius: number, color = 0xff8a1f) {
    const n = Math.floor(18 + radius * 6);
    for (let i = 0; i < n; i++) {
      this.v.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(radius * (1 + Math.random() * 2.5));
      this.add.spawn(pos, this.v, radius * 0.3 * (0.6 + Math.random()), 0.5 + Math.random() * 0.4, 0xfff0b0, color, 0, 3.2, 1.2);
    }
    for (let i = 0; i < n * 0.6; i++) {
      this.v.set(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(radius * (0.6 + Math.random() * 1.2));
      this.smoke.spawn(pos, this.v, radius * 0.5, 1.2 + Math.random() * 0.8, 0x4a4540, 0x1a1816, -0.5, 1.8, 1.8);
    }
    for (let i = 0; i < 14; i++) {
      this.v.set(Math.random() - 0.5, Math.random() * 1.2, Math.random() - 0.5).normalize().multiplyScalar(8 + Math.random() * 10);
      this.add.spawn(pos, this.v, 0.09, 0.6 + Math.random() * 0.5, 0xffd27a, 0xff3a00, 14, 0.5);
    }
  }

  burst(pos: THREE.Vector3, color: number, n = 12, speed = 4, size = 0.12, life = 0.5, grav = 0) {
    for (let i = 0; i < n; i++) {
      this.v2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      this.add.spawn(pos, this.v2, size, life * (0.6 + Math.random() * 0.6), color, color, grav, 1.5);
    }
  }

  flame(pos: THREE.Vector3, spread: number, up = 2.5) {
    this.v.set((Math.random() - 0.5) * spread, 0, (Math.random() - 0.5) * spread);
    this.v2.copy(pos).add(this.v);
    this.v.set((Math.random() - 0.5) * 0.4, up * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 0.4);
    this.add.spawn(this.v2, this.v, 0.5 + Math.random() * 0.5, 0.6 + Math.random() * 0.4, 0xffb23a, 0xd02000, 0, 0.5, 0.2);
    if (Math.random() < 0.25) {
      this.v.set((Math.random() - 0.5) * 0.4, up * 0.8, (Math.random() - 0.5) * 0.4);
      this.smoke.spawn(this.v2, this.v, 0.5, 1.0, 0x3a3532, 0x111111, -0.4, 0.5, 1.5);
    }
  }

  ring(pos: THREE.Vector3, color: number, radius: number, n = 28, y = 0.1) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.v.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(radius * 2.4);
      this.v2.copy(pos);
      this.v2.y += y;
      this.add.spawn(this.v2, this.v, 0.22, 0.45, color, color, 0, 1.8);
    }
  }
}
