import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CharModel } from "./characters";
import { LEGENDS, type LegendId } from "./legends";
import { WEAPON_MAP } from "./weapons";
import { softTexture } from "./fx";

export class LobbyScene {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  main: CharModel | null = null;
  squad: (CharModel | null)[] = [null, null];
  squadIds: LegendId[] = [];
  legend: LegendId = "blitz";
  weapon = "falcon";
  ring!: THREE.Mesh;
  ring2!: THREE.Mesh;
  halo!: THREE.Mesh;
  rim1 = new THREE.PointLight(0xff8a1f, 80, 14, 1.6);
  rim2 = new THREE.PointLight(0x35e6ff, 60, 14, 1.6);
  key = new THREE.SpotLight(0xffe0c0, 260, 20, 0.7, 0.6, 1.4);
  particles!: THREE.Points;
  raf = 0;
  running = false;
  t = 0;
  spawnT = 1;
  rot = 0;
  rotV = 0;
  dragging = false;
  lastX = 0;
  mouse = new THREE.Vector2();
  disposed = false;

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    this.scene.fog = new THREE.FogExp2(0x0a0a18, 0.045);

    // platform
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.3, 64), new THREE.MeshStandardMaterial({ color: 0x14161f, metalness: 0.85, roughness: 0.35 }));
    plat.position.y = -0.15;
    plat.receiveShadow = true;
    this.scene.add(plat);
    const top = new THREE.Mesh(new THREE.CircleGeometry(3.4, 64), new THREE.MeshStandardMaterial({ color: 0x1b1e2a, metalness: 0.6, roughness: 0.25 }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.002;
    top.receiveShadow = true;
    this.scene.add(top);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.035, 8, 96), new THREE.MeshBasicMaterial({ color: 0xff8a1f }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.02;
    this.scene.add(this.ring);
    this.ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.015, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 }));
    this.ring2.rotation.x = Math.PI / 2;
    this.ring2.position.y = 0.02;
    this.scene.add(this.ring2);
    // big halo behind
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.06, 12, 128), new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.8 }));
    this.halo.position.set(0, 3.2, -5);
    this.scene.add(this.halo);
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.02, 12, 128), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 }));
    halo2.position.copy(this.halo.position);
    this.scene.add(halo2);
    // light shafts (planes)
    const shaftMat = new THREE.MeshBasicMaterial({ map: softTexture(), color: 0xffffff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 14), shaftMat);
      s.position.set(-4 + i * 2, 5, -4 - i * 0.3);
      s.rotation.z = 0.2;
      this.scene.add(s);
    }
    // particles
    const n = 220;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 16;
      pos[i * 3 + 1] = Math.random() * 7;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 10 - 1;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.particles = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.07, map: softTexture(), transparent: true, opacity: 0.9, color: 0xffcf9a, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.scene.add(this.particles);

    this.scene.add(new THREE.HemisphereLight(0x8a7ad0, 0x22222a, 0.8));
    this.key.position.set(2.5, 7, 5);
    this.key.target.position.set(0, 1, 0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.scene.add(this.key, this.key.target);
    this.rim1.position.set(-3.5, 2.5, -2);
    this.rim2.position.set(3.5, 2.5, -2);
    this.scene.add(this.rim1, this.rim2);

    this.camera.position.set(0, 1.5, 7.4);
    this.setLegend("blitz", "falcon");
    canvas.addEventListener("pointerdown", this.down);
    window.addEventListener("pointerup", this.up);
    window.addEventListener("pointermove", this.move);
    window.addEventListener("resize", this.resize);
    this.resize();
  }

  down = (e: PointerEvent) => { this.dragging = true; this.lastX = e.clientX; };
  up = () => { this.dragging = false; };
  move = (e: PointerEvent) => {
    this.mouse.set((e.clientX / window.innerWidth - 0.5) * 2, (e.clientY / window.innerHeight - 0.5) * 2);
    if (this.dragging) {
      this.rotV = (e.clientX - this.lastX) * 0.01;
      this.rot += this.rotV;
      this.lastX = e.clientX;
    }
  };

  resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private place(m: CharModel, x: number, z: number, s: number, ry: number) {
    m.root.position.set(x, 0, z);
    m.root.scale.setScalar(s);
    m.root.rotation.y = ry;
    m.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = true; } });
  }

  setLegend(id: LegendId, weapon: string) {
    const changed = id !== this.legend || !this.main;
    this.legend = id;
    this.weapon = weapon;
    const L = LEGENDS[id];
    if (changed) {
      if (this.main) this.scene.remove(this.main.root);
      this.main = new CharModel(L);
      this.main.setWeapon(WEAPON_MAP[weapon]);
      this.scene.add(this.main.root);
      this.place(this.main, 0, 0.3, 1.9, -0.25);
      this.spawnT = 0;
      (this.ring.material as THREE.MeshBasicMaterial).color.setHex(L.accent);
      (this.halo.material as THREE.MeshBasicMaterial).color.setHex(L.color);
      this.rim1.color.setHex(L.color);
      this.rim2.color.setHex(L.accent);
    } else if (this.main) this.main.setWeapon(WEAPON_MAP[weapon]);
    for (const s of this.squad) if (s) s.setWeapon(WEAPON_MAP[weapon === "falcon" ? "hornet" : "falcon"]);
  }

  setSquad(ids: LegendId[]) {
    if (ids.join() === this.squadIds.join()) return;
    this.squadIds = ids;
    this.squad.forEach((s) => s && this.scene.remove(s.root));
    this.squad = ids.slice(0, 2).map((id, i) => {
      const m = new CharModel(LEGENDS[id]);
      m.setWeapon(WEAPON_MAP[i === 0 ? "hornet" : "tempest"]);
      this.scene.add(m.root);
      this.place(m, i === 0 ? -2.6 : 2.6, -1.4, 1.7, i === 0 ? 0.35 : -0.35);
      return m;
    });
  }

  start() {
    this.running = true;
    let last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.t += dt;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  update(dt: number) {
    this.spawnT = Math.min(1, this.spawnT + dt * 2.2);
    const e = 1 - Math.pow(1 - this.spawnT, 3);
    if (!this.dragging) this.rotV *= 0.94;
    if (!this.dragging) this.rot += this.rotV * 0.3;
    this.rot *= 1 - dt * 0.4;
    const m = this.main;
    if (m) {
      m.root.rotation.y = -0.25 + this.rot + Math.sin(this.t * 0.5) * 0.06;
      m.root.scale.setScalar(1.9 * (0.9 + 0.1 * e));
      m.root.position.y = (1 - e) * -0.4;
      m.pose({ t: this.t, speed: 0, crouch: 0, pitch: 0.05, sprint: false, relaxed: true });
    }
    this.squad.forEach((s, i) => {
      if (!s) return;
      s.pose({ t: this.t + i * 1.7, speed: 0, crouch: 0, pitch: 0, sprint: false, relaxed: true });
      s.root.rotation.y = (i === 0 ? 0.35 : -0.35) + Math.sin(this.t * 0.4 + i) * 0.05;
    });
    this.ring.scale.setScalar(1 + (1 - e) * 0.15);
    this.ring2.rotation.z += dt * 0.3;
    this.halo.rotation.z += dt * 0.1;
    (this.halo.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(this.t * 1.5) * 0.15 + (1 - e) * 0.4;
    const pos = this.particles.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + dt * (0.15 + (i % 7) * 0.04);
      if (y > 7) y = 0;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(this.t + i) * dt * 0.05);
    }
    pos.needsUpdate = true;
    this.camera.position.x += (this.mouse.x * 0.5 - this.camera.position.x) * dt * 2;
    this.camera.position.y += (1.55 - this.mouse.y * 0.25 - this.camera.position.y) * dt * 2;
    this.camera.lookAt(0, 1.35, 0);
  }

  dispose() {
    this.running = false;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("pointerdown", this.down);
    window.removeEventListener("pointerup", this.up);
    window.removeEventListener("pointermove", this.move);
    window.removeEventListener("resize", this.resize);
    this.renderer.dispose();
  }
}
