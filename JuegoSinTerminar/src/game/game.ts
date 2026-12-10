import * as THREE from "three";
import { Actor, makeW, type WState } from "./actor";
import { LEGENDS, type LegendDef, type LegendId } from "./legends";
import { WEAPONS, WEAPON_MAP, type WeaponDef } from "./weapons";
import { World, buildMatchLayout, buildPracticeLayout, rayBox, rayN, type Layout } from "./world";
import { FX } from "./fx";
import { ViewModel } from "./viewmodel";
import { CharModel } from "./characters";
import { buildGun, type GunModel } from "./gunmodels";
import { audio } from "./audio";
import { BotBrain } from "./bots";
import { castAbility, type Effect } from "./abilities";

export type Mode = "practice" | "tdm";

export interface GameOpts {
  mode: Mode;
  legend: LegendId;
  loadout: [string, string];
  difficulty: number;
  sens: number;
  fov: number;
  volume: number;
  squad: LegendId[];
  enemies: LegendId[];
}

export interface HudState {
  mode: Mode;
  hp: number; maxHp: number; sh: number; maxSh: number;
  wName: string; wIdx: number; ammo: number; mag: number; reloading: boolean; reloadP: number;
  weapons: { name: string; id: string }[];
  q: { cd: number; max: number }; e: { cd: number; max: number }; x: { charge: number };
  legend: LegendId;
  cross: number; scoped: boolean; scopeZoom: number; ads: number; sniper: boolean; scopeLow: boolean;
  hit: { seq: number; kind: "body" | "head" | "shield" | "kill" };
  dmg: { id: number; amt: number; head: boolean; x: number; y: number; t: number }[];
  ind: { id: number; ang: number; t: number }[];
  feed: { id: number; text: string; color: string; t: number }[];
  score: [number, number]; target: number; timeLeft: number;
  alive: boolean; respawn: number; killer: string;
  prompt: string | null;
  banner: { text: string; sub: string; id: number } | null;
  phase: boolean; cloak: boolean; alert: boolean;
  statuses: { name: string; t: number; color: string }[];
  dps: { total: number; dps: number; last: number };
  roster: { name: string; legend: LegendId; hp: number; max: number; alive: boolean; self: boolean }[];
  board: { name: string; legend: LegendId; team: number; kills: number; deaths: number; self: boolean }[];
  paused: boolean; locked: boolean; ended: null | { win: boolean; score: [number, number]; kills: number; deaths: number };
  healing: number; healReady: boolean; healCd: number;
  fps: number;
  speed: number;
  pings: number;
}

const GRAV = 22;
const WALK = 5.3;
const SPRINT = 7.7;
const CROUCH = 2.8;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

const DUMMY_LEGEND: LegendDef = { ...LEGENDS.rook, id: "rook", name: "MUÑECO", color: 0xd9d9d9, color2: 0x55585f, accent: 0xff7a1a };

export interface SoundEvt { pos: THREE.Vector3; team: number; t: number; r: number }
export interface RayHit { t: number; actor: Actor | null; head: boolean; nx: number; ny: number; nz: number; world: boolean }

export class Game {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  world: World;
  fx: FX;
  vm = new ViewModel();
  camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 1200);
  actors: Actor[] = [];
  player!: Actor;
  effects: Effect[] = [];
  sounds: SoundEvt[] = [];
  time = 0;
  paused = false;
  locked = false;
  running = false;
  raf = 0;
  last = 0;
  hudAcc = 0;
  mmAcc = 0;
  fpsAcc = 0;
  fpsFrames = 0;
  fps = 60;
  mode: Mode;
  layout: Layout;
  opts: GameOpts;
  onHud: (h: HudState) => void = () => {};
  minimap: HTMLCanvasElement | null = null;
  mmStatic: HTMLCanvasElement | null = null;

  keys = new Set<string>();
  mouse = { l: false, r: false };
  lookDX = 0;
  lookDY = 0;
  jumpBuf = 0;
  sens: number;
  hfov: number;
  curFov = 70;
  shake = 0;
  camRoll = 0;
  camDip = { x: 0, v: 0 };
  fovKick = 0;
  hitSeq = 0;
  hitKind: "body" | "head" | "shield" | "kill" = "body";
  dmgNums: HudState["dmg"] = [];
  inds: HudState["ind"] = [];
  feed: HudState["feed"] = [];
  idc = 1;
  banner: HudState["banner"] = null;
  bannerT = 0;
  score: [number, number] = [0, 0];
  target = 30;
  timeLeft = 600;
  ended: HudState["ended"] = null;
  killerName = "";
  pings = 0;
  dpsLog: { t: number; d: number }[] = [];
  lastDmg = 0;
  pickups: { def: WeaponDef; pos: THREE.Vector3; gun: GunModel; obj: THREE.Group }[] = [];
  prompt: string | null = null;
  nearPickup: number = -1;
  dummyTimers: { actor: Actor; t: number }[] = [];
  squad: Actor[] = [];
  killcam = 0;
  sunk = false;
  statusList: HudState["statuses"] = [];
  scopeZoom = 1;

  constructor(canvas: HTMLCanvasElement, opts: GameOpts) {
    this.canvas = canvas;
    this.opts = opts;
    this.mode = opts.mode;
    this.paused = true;
    this.sens = opts.sens;
    this.hfov = opts.fov;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    audio.init();
    audio.setVolume(opts.volume);

    this.layout = opts.mode === "tdm" ? buildMatchLayout() : buildPracticeLayout();
    this.world = new World(this.layout, this.renderer);
    this.fx = new FX(this.world.scene);
    this.world.scene.add(this.camera);
    this.vm.setEnv(this.world.env);
    audio.setVolume(opts.volume);
    this.setup();
    this.resize();
    this.bindEvents();
    this.buildMinimapStatic();
  }

  // ------------------------------------------------------------------ setup
  private randWeapon(primary: boolean): WeaponDef {
    const pool = primary ? WEAPONS.filter((w) => !["sidewinder", "marshal"].includes(w.id)) : WEAPONS.filter((w) => ["sidewinder", "marshal", "wasp", "hornet", "breaker"].includes(w.id));
    return pool[Math.floor(Math.random() * pool.length)];
  }

  createActor(name: string, kind: Actor["kind"], team: number, legend: LegendDef, w0: WeaponDef, w1: WeaponDef, pos: THREE.Vector3, yaw: number): Actor {
    const a = new Actor(name, kind, team, legend);
    a.pos.copy(pos);
    a.spawnPos.copy(pos);
    a.yaw = yaw;
    a.maxShield = legend.maxShield;
    a.shield = a.maxShield;
    a.weapons = [makeW(w0), makeW(w1)];
    a.cdMax = { q: legend.q.cd, e: legend.e.cd };
    if (kind !== "player") {
      a.model = new CharModel(legend);
      a.model.setWeapon(w0);
      this.world.scene.add(a.model.root);
      if (team === 0 && kind === "bot") this.makeTag(a);
    }
    this.actors.push(a);
    return a;
  }

  private makeTag(a: Actor) {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 64;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.scale.set(1.5, 0.375, 1);
    sp.position.y = 2.25;
    sp.renderOrder = 1000;
    a.model!.root.add(sp);
    a.tag = sp;
    this.drawTag(a);
  }
  private drawTag(a: Actor) {
    if (!a.tag) return;
    const tex = (a.tag.material as THREE.SpriteMaterial).map as THREE.CanvasTexture;
    const c = tex.image as HTMLCanvasElement;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, 256, 64);
    g.font = "bold 26px 'Arial Black', Arial";
    g.textAlign = "center";
    g.fillStyle = "rgba(0,0,0,0.6)";
    g.fillText(a.name, 129, 27);
    g.fillStyle = "#7fd0ff";
    g.fillText(a.name, 128, 26);
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fillRect(48, 38, 160, 10);
    g.fillStyle = a.legend.cssAccent;
    g.fillRect(50, 40, (156 * a.hp) / a.maxHp, 6);
    g.fillStyle = "#58b8ff";
    g.fillRect(50, 40, (156 * a.shield) / Math.max(1, a.maxShield) * 0.0, 6);
    tex.needsUpdate = true;
    a.tagHp = a.hp;
  }

  private setup() {
    const o = this.opts;
    const L = LEGENDS[o.legend];
    const w0 = WEAPON_MAP[o.loadout[0]], w1 = WEAPON_MAP[o.loadout[1]];
    const sp = this.layout.spawns;
    this.player = this.createActor("TÚ", "player", 0, L, w0, w1, sp[0][0], o.mode === "tdm" ? 0 : 0);
    this.player.pos.copy(sp[0][0]);
    this.player.yaw = this.mode === "tdm" ? 0 : 0;
    this.vm.setLegend(L);
    this.vm.equip(w0, true);
    this.player.ult = this.mode === "practice" ? 1 : 0.0;

    if (this.mode === "tdm") {
      const names = ["Nyx", "Rafa", "Kira", "Dante", "Zoe", "Mako", "Ivo", "Lena", "Tomás", "Sasha", "Orion", "Pili"];
      let ni = Math.floor(Math.random() * names.length);
      const nn = () => names[ni++ % names.length];
      o.squad.slice(0, 2).forEach((id, i) => {
        const b = this.createActor(nn(), "bot", 0, LEGENDS[id], this.randWeapon(true), this.randWeapon(false), sp[0][1 + i], 0);
        b.brain = new BotBrain(this, b, Math.min(1, o.difficulty + 0.1));
        this.squad.push(b);
      });
      o.enemies.slice(0, 3).forEach((id, i) => {
        const b = this.createActor(nn(), "bot", 1, LEGENDS[id], this.randWeapon(true), this.randWeapon(false), sp[1][i], Math.PI);
        b.brain = new BotBrain(this, b, o.difficulty);
      });
      this.player.ult = 0.15;
      this.banner = { text: "ESCUADRÓN SKIRMISH", sub: "Primer equipo en llegar a 30 eliminaciones", id: this.idc++ };
      this.bannerT = 4;
    } else {
      this.setupPractice();
      this.banner = { text: "CAMPO DE PRÁCTICA", sub: "Camina hacia los pedestales y pulsa F para equipar armas", id: this.idc++ };
      this.bannerT = 5;
    }
    // initial camera
    this.player.yaw = this.mode === "tdm" ? 0 : 0;
  }

  private setupPractice() {
    const dl = DUMMY_LEGEND;
    const sidew = WEAPON_MAP.sidewinder;
    const stat: [number, number][] = [[-6, 10], [7, 20], [-8, 35], [5, 50], [-4, 70], [3, 90]];
    for (const [x, d] of stat) this.addDummy(new THREE.Vector3(x, 0, 52 - d), dl, sidew, null);
    this.addDummy(new THREE.Vector3(0, 0, 24), dl, sidew, { x0: -12, x1: 12, speed: 3.8, dir: 1, home: new THREE.Vector3(0, 0, 24) });
    this.addDummy(new THREE.Vector3(0, 0, 8), dl, sidew, { x0: -13, x1: 13, speed: 5.6, dir: -1, home: new THREE.Vector3(0, 0, 8) });
    this.addDummy(new THREE.Vector3(6, 0, -8), dl, sidew, { x0: -10, x1: 10, speed: 4.4, dir: 1, home: new THREE.Vector3(6, 0, -8) });
    // weapon pedestals
    WEAPONS.forEach((def, i) => {
      const x = -30 + i * 6;
      const g = buildGun(def);
      const obj = new THREE.Group();
      g.root.scale.setScalar(1.7);
      obj.add(g.root);
      obj.position.set(x, 1.55, 58);
      this.world.scene.add(obj);
      const c = document.createElement("canvas");
      c.width = 512; c.height = 128;
      const ctx = c.getContext("2d")!;
      ctx.font = "bold 54px 'Arial Black', Arial";
      ctx.textAlign = "center";
      ctx.shadowColor = "#" + def.spec.accent.toString(16).padStart(6, "0");
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#fff";
      ctx.fillText(def.name, 256, 58);
      ctx.font = "28px Arial";
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#b8c4d8";
      ctx.fillText(def.cls, 256, 100);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
      lab.scale.set(4.2, 1.05, 1);
      lab.position.set(x, 3.1, 58);
      this.world.scene.add(lab);
      this.pickups.push({ def, pos: new THREE.Vector3(x, 0, 58), gun: g, obj });
    });
  }

  private addDummy(pos: THREE.Vector3, legend: LegendDef, w: WeaponDef, mv: Actor["dummy"]) {
    const a = this.createActor("Muñeco", "dummy", 1, legend, w, w, pos, Math.PI);
    a.maxHp = 150;
    a.hp = 150;
    a.maxShield = 50;
    a.shield = 50;
    a.dummy = mv;
    a.model!.pose({ t: 0, speed: 0, crouch: 0, pitch: 0, sprint: false });
  }

  spawnPracticeBot(): boolean {
    const n = this.actors.filter((a) => a.kind === "bot" && a.alive).length;
    if (n >= 3) { this.notify("Máximo 3 bots de práctica a la vez", "#ffb36a"); return false; }
    const ids = Object.keys(LEGENDS) as LegendId[];
    const lg = LEGENDS[ids[Math.floor(Math.random() * ids.length)]];
    const p = this.layout.spawns[1][n % 3].clone();
    const b = this.createActor("Bot " + lg.name, "bot", 1, lg, this.randWeapon(true), this.randWeapon(false), p, 0);
    b.brain = new BotBrain(this, b, this.opts.difficulty);
    this.notify(`Bot ${lg.name} desplegado`, "#ff7a6a");
    return true;
  }
  clearPracticeBots() {
    for (const a of [...this.actors]) if (a.kind === "bot" || a.kind === "decoy" || a.kind === "turret") this.removeActor(a);
  }

  removeActor(a: Actor) {
    const i = this.actors.indexOf(a);
    if (i >= 0) this.actors.splice(i, 1);
    if (a.model) this.world.scene.remove(a.model.root);
    if (a.obj) this.world.scene.remove(a.obj);
  }

  // ------------------------------------------------------------------ events
  private onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) { if (["Space", "ArrowUp", "ArrowDown", "Tab"].includes(e.code)) e.preventDefault(); return; }
    this.keys.add(e.code);
    if (["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (this.paused || this.ended) return;
    const p = this.player;
    switch (e.code) {
      case "Space": this.jumpBuf = 0.14; break;
      case "KeyR": p.input.reload = true; break;
      case "Digit1": this.switchWeapon(p, 0); break;
      case "Digit2": this.switchWeapon(p, 1); break;
      case "KeyQ": this.tryAbility(p, "q"); break;
      case "KeyE": this.tryAbility(p, "e"); break;
      case "KeyX": this.tryAbility(p, "x"); break;
      case "KeyF": this.interact(); break;
      case "KeyG": if (this.mode === "practice") this.spawnPracticeBot(); break;
      case "KeyK": if (this.mode === "practice") { this.clearPracticeBots(); this.notify("Bots eliminados", "#9fb4d0"); } break;
      case "KeyJ":
        if (this.mode === "practice") {
          p.cd.q = 0; p.cd.e = 0; p.ult = 1; p.healCd = 0;
          this.notify("Habilidades restablecidas", "#6aff9a");
        }
        break;
      case "KeyH": p.input.heal = true; break;
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === "KeyH") this.player.input.heal = false;
  };
  private onMouseMove = (e: MouseEvent) => {
    if (!this.locked) return;
    this.lookDX += e.movementX;
    this.lookDY += e.movementY;
  };
  private onMouseDown = (e: MouseEvent) => {
    if (this.paused || this.ended) return;
    if (e.button === 0) this.mouse.l = true;
    if (e.button === 2) this.mouse.r = true;
  };
  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouse.l = false;
    if (e.button === 2) this.mouse.r = false;
  };
  private onWheel = (e: WheelEvent) => {
    if (!this.locked || this.paused) return;
    this.switchWeapon(this.player, this.player.cur === 0 ? 1 : 0);
    e.preventDefault();
  };
  private onLock = () => {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked && !this.ended) this.paused = true;
    if (this.locked) { this.paused = false; audio.init(); }
    this.mouse.l = this.mouse.r = false;
    this.emitHud();
  };
  private onResize = () => this.resize();
  private onCtx = (e: Event) => e.preventDefault();
  private onBlur = () => { this.keys.clear(); this.mouse.l = this.mouse.r = false; };

  private bindEvents() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    document.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("wheel", this.onWheel, { passive: false });
    document.addEventListener("pointerlockchange", this.onLock);
    window.addEventListener("resize", this.onResize);
    window.addEventListener("blur", this.onBlur);
    this.canvas.addEventListener("contextmenu", this.onCtx);
  }

  requestLock() {
    audio.init();
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (r && typeof r.catch === "function") r.catch(() => {});
    } catch { /* ignore */ }
  }
  resume() {
    this.paused = false;
    this.requestLock();
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    document.removeEventListener("mousemove", this.onMouseMove);
    window.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    window.removeEventListener("wheel", this.onWheel);
    document.removeEventListener("pointerlockchange", this.onLock);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("blur", this.onBlur);
    this.canvas.removeEventListener("contextmenu", this.onCtx);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.renderer.dispose();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.vm.resize(w / h);
  }

  setSettings(sens: number, fov: number, vol: number) {
    this.sens = sens;
    this.hfov = fov;
    audio.setVolume(vol);
  }

  start() {
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.fpsFrames++;
      this.fpsAcc += dt;
      if (this.fpsAcc > 0.5) { this.fps = Math.round(this.fpsFrames / this.fpsAcc); this.fpsFrames = 0; this.fpsAcc = 0; }
      if (!this.paused) this.update(dt);
      this.render(dt);
      this.hudAcc += dt;
      if (this.hudAcc > 0.033 || this.paused) { this.hudAcc = 0; this.emitHud(); }
      this.mmAcc += dt;
      if (this.mmAcc > 0.08) { this.mmAcc = 0; this.drawMinimap(); }
    };
    this.raf = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------------ utils
  eye(a: Actor, out: THREE.Vector3) {
    return out.set(a.pos.x, a.pos.y + a.eyeH, a.pos.z);
  }
  forward(a: Actor, out: THREE.Vector3, rec = true) {
    const p = a.pitch + (rec ? a.rec.pitch : 0), y = a.yaw + (rec ? a.rec.yaw : 0);
    const cp = Math.cos(p);
    return out.set(-Math.sin(y) * cp, Math.sin(p), -Math.cos(y) * cp);
  }
  enemiesOf(a: Actor): Actor[] {
    return this.actors.filter((t) => t.alive && t.team !== a.team);
  }
  emitSound(pos: THREE.Vector3, team: number, r: number) {
    this.sounds.push({ pos: pos.clone(), team, t: this.time, r });
    if (this.sounds.length > 60) this.sounds.shift();
  }
  addEffect(e: Effect) {
    this.effects.push(e);
  }
  notify(text: string, color = "#ffffff") {
    this.feed.push({ id: this.idc++, text, color, t: this.time });
    if (this.feed.length > 6) this.feed.shift();
  }
  isTargetable(t: Actor) {
    return t.alive && !(t.fx.phase > 0);
  }

  /** Ray vs actors; returns nearest */
  rayActors(o: THREE.Vector3, d: THREE.Vector3, maxT: number, team: number, ignore?: Actor | null): { actor: Actor; t: number; head: boolean } | null {
    let best: { actor: Actor; t: number; head: boolean } | null = null;
    let bt = maxT;
    for (const t of this.actors) {
      if (!t.alive || t === ignore || t.team === team || t.fx.phase > 0) continue;
      const p = t.pos;
      const bodyTop = t.kind === "turret" ? t.h : t.h - 0.3;
      const hr = t.r + 0.02;
      const tb = rayBox(o.x, o.y, o.z, d.x, d.y, d.z, { x0: p.x - hr, x1: p.x + hr, y0: p.y, y1: p.y + bodyTop, z0: p.z - hr, z1: p.z + hr }, bt);
      let th = -1;
      if (t.kind !== "turret") {
        // head sphere
        const cx = p.x, cy = p.y + t.h - 0.17, cz = p.z, R = 0.2;
        const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
        const b = ox * d.x + oy * d.y + oz * d.z;
        const c = ox * ox + oy * oy + oz * oz - R * R;
        const disc = b * b - c;
        if (disc >= 0) {
          const s = -b - Math.sqrt(disc);
          if (s >= 0 && s < bt) th = s;
        }
      }
      if (th >= 0 && (tb < 0 || th <= tb)) {
        if (th < bt) { bt = th; best = { actor: t, t: th, head: true }; }
      } else if (tb >= 0 && tb < bt) { bt = tb; best = { actor: t, t: tb, head: false }; }
    }
    return best;
  }

  hitscan(o: THREE.Vector3, d: THREE.Vector3, maxT: number, team: number, ignore?: Actor | null): RayHit {
    const out = { nx: 0, ny: 1, nz: 0 };
    const tw = this.world.rayWorld(o.x, o.y, o.z, d.x, d.y, d.z, maxT, team, out);
    const lim = tw >= 0 ? tw : maxT;
    const ha = this.rayActors(o, d, lim, team, ignore);
    if (ha) return { t: ha.t, actor: ha.actor, head: ha.head, nx: 0, ny: 0, nz: 0, world: false };
    if (tw >= 0) return { t: tw, actor: null, head: false, nx: out.nx, ny: out.ny, nz: out.nz, world: true };
    return { t: maxT, actor: null, head: false, nx: 0, ny: 0, nz: 0, world: false };
  }

  /** line of sight (world only) */
  los(a: THREE.Vector3, b: THREE.Vector3, team: number): boolean {
    _v.subVectors(b, a);
    const d = _v.length();
    if (d < 0.01) return true;
    _v.multiplyScalar(1 / d);
    const t = this.world.rayWorld(a.x, a.y, a.z, _v.x, _v.y, _v.z, d - 0.05, team);
    return t < 0;
  }

  aimRay(a: Actor, maxD: number): { point: THREE.Vector3; normal: THREE.Vector3; hit: boolean } {
    const o = this.eye(a, new THREE.Vector3());
    const d = this.forward(a, new THREE.Vector3(), false);
    const out = { nx: 0, ny: 1, nz: 0 };
    const t = this.world.rayWorld(o.x, o.y, o.z, d.x, d.y, d.z, maxD, -1, out);
    if (t < 0) return { point: o.clone().addScaledVector(d, maxD), normal: new THREE.Vector3(0, 1, 0), hit: false };
    return { point: o.clone().addScaledVector(d, t), normal: new THREE.Vector3(out.nx, out.ny, out.nz), hit: true };
  }

  // ------------------------------------------------------------------ weapons
  switchWeapon(a: Actor, i: number) {
    if (i === a.cur || !a.alive || a.fx.phase > 0) return;
    const w = a.weapon;
    w.reloading = false;
    a.cur = i;
    const nw = a.weapon;
    nw.reloading = false;
    nw.burstLeft = 0;
    const quick = a.legend.id === "blitz" ? 0.6 : 1;
    a.swapT = nw.def.swap * quick + 0.1;
    if (a.isPlayer) {
      this.vm.equip(nw.def);
      this.vm.drawDur = nw.def.swap * quick;
    } else if (a.model) a.model.setWeapon(nw.def);
  }

  private rateMul(a: Actor) {
    return a.fx.overclock > 0 ? 1.25 : 1;
  }

  startReload(a: Actor) {
    const w = a.weapon;
    if (w.reloading || w.ammo >= w.def.mag || a.fx.phase > 0) return;
    const rm = a.fx.overclock > 0 ? 1.7 : 1;
    w.reloading = true;
    w.relT = 0;
    w.loaded = 0;
    if (w.def.reloadType === "shell") {
      const n = w.def.mag - w.ammo;
      w.relDur = 0.22 + n * w.def.shellTime / rm + 0.25;
      if (a.isPlayer) this.vm.startReload(false, w.relDur, n);
    } else {
      const empty = w.ammo === 0;
      w.relDur = (w.def.reload * (empty ? 1.18 : 1)) / rm;
      if (a.isPlayer) this.vm.startReload(empty, w.relDur);
    }
    if (!a.isPlayer) audio.play("magout", a.pos, 0.5);
    a.sprintLock = 0;
  }

  private updateWeapon(a: Actor, dt: number) {
    const w = a.weapon;
    w.cd = Math.max(0, w.cd - dt);
    w.burstWait = Math.max(0, w.burstWait - dt);
    a.swapT = Math.max(0, a.swapT - dt);
    w.heat = Math.max(0, w.heat - dt * 3.2);
    if (this.time - w.lastShot > 0.3) w.recIdx = 0;
    a.recoilVis = Math.max(0, a.recoilVis - dt * 10);
    const def = w.def;
    // reload progression
    if (w.reloading) {
      w.relT += dt;
      if (def.reloadType === "shell") {
        const per = def.shellTime / (a.fx.overclock > 0 ? 1.7 : 1);
        const need = def.mag - w.ammo;
        while (need > 0 && w.loaded < Math.min(need + w.loaded, def.mag) && w.relT >= 0.22 + (w.loaded + 0.6) * per && w.ammo < def.mag) {
          w.ammo++;
          w.loaded++;
        }
        if (w.ammo >= def.mag && w.relT > 0.22 + w.loaded * per + 0.1) { /* wait for outro */ }
        if (w.relT >= w.relDur) { w.reloading = false; w.ammo = def.mag; }
      } else if (w.relT >= w.relDur) {
        w.reloading = false;
        w.ammo = def.mag;
      }
    }
    // auto reload when empty
    if (w.ammo <= 0 && !w.reloading && w.cd <= 0) this.startReload(a);
    if (a.input.reload) {
      a.input.reload = false;
      this.startReload(a);
    }
    // fire logic
    const fire = a.input.fire && a.alive && a.swapT <= 0 && !(a.fx.phase > 0) && a.healT <= 0.0001 + 0 && !a.sliding0;
    const press = fire && !a.firePrev;
    a.firePrev = a.input.fire;
    if (!fire) { if (def.mode !== "burst") w.burstLeft = 0; if (w.burstLeft > 0 && def.mode === "burst") { /* continue burst */ } }
    if (w.reloading && def.reloadType === "shell" && press && w.ammo > 0) {
      w.reloading = false;
      if (a.isPlayer) this.vm.cancelReload();
    }
    if (w.reloading || w.cd > 0) { /* cannot */ } else {
      if (def.mode === "burst") {
        if (press && w.burstWait <= 0 && w.ammo > 0) w.burstLeft = def.burst;
        if (w.burstLeft > 0 && w.ammo > 0) {
          this.shoot(a);
          w.burstLeft--;
          if (w.burstLeft === 0) w.burstWait = def.burstGap;
        } else if (w.ammo <= 0) w.burstLeft = 0;
      } else if (fire && (def.mode === "auto" || press)) {
        if (w.ammo > 0) this.shoot(a);
        else if (press) { if (a.isPlayer) audio.play("click"); }
      }
    }
  }

  shoot(a: Actor) {
    const w = a.weapon, def = w.def;
    w.ammo--;
    const ads = a.adsAmt;
    const interval = 60 / def.rpm / this.rateMul(a);
    w.cd = def.mode === "bolt" ? 60 / def.rpm : interval;
    w.lastShot = this.time;
    a.lastDmgT = a.lastDmgT; // noop
    a.sprintLock = 0.2;
    a.recoilVis = 1;
    const o = this.eye(a, new THREE.Vector3());
    const fwd = this.forward(a, new THREE.Vector3(), true);
    // spread
    const speed = Math.hypot(a.vel.x, a.vel.z);
    let spread = THREE.MathUtils.lerp(def.hip, def.ads, ads);
    spread *= 1 + Math.min(1.2, speed / 8) * 0.6 + (a.onGround ? 0 : 1.2) - a.crouchAmt * 0.3;
    spread += w.heat * 0.9;
    w.heat = Math.min(3.5, w.heat + 0.2 + def.recV * 0.1);
    const right = _v2.set(Math.cos(a.yaw + a.rec.yaw), 0, -Math.sin(a.yaw + a.rec.yaw));
    const up = _v3.crossVectors(right, fwd).normalize();
    const muzzle = a.isPlayer ? this.vm.muzzleWorld : this.muzzleOf(a, _v.clone());
    const dmgMul = a.fx.overclock > 0 ? 1 : 1;
    for (let i = 0; i < def.pellets; i++) {
      const ang = THREE.MathUtils.degToRad(spread) * Math.sqrt(Math.random());
      const rot = Math.random() * Math.PI * 2;
      const dir = fwd.clone().addScaledVector(right, Math.cos(rot) * Math.tan(ang)).addScaledVector(up, Math.sin(rot) * Math.tan(ang)).normalize();
      const hit = this.hitscan(o, dir, 300, a.team, a);
      const hp = o.clone().addScaledVector(dir, hit.t);
      const tracerFrom = a.isPlayer ? muzzle.clone() : muzzle.clone();
      if (def.pellets === 1 || i % 2 === 0) this.fx.tracers.spawn(tracerFrom, hp, def.tracer, def.pellets > 1 ? 0.008 : 0.013);
      if (hit.actor) {
        const t = hit.actor;
        const dist = hit.t;
        let dm = def.dmg;
        const k = THREE.MathUtils.clamp((dist - def.range0) / Math.max(1, def.range1 - def.range0), 0, 1);
        dm *= 1 - k * (1 - def.minMul);
        if (hit.head) dm *= def.headMul;
        dm *= dmgMul;
        this.damage(t, dm, a, { head: hit.head, pos: hp, from: o });
        this.fx.blood(hp, dir.clone().multiplyScalar(-1), t.kind === "turret" || t.kind === "dummy" ? 0xffcc88 : 0xff3a2a);
      } else if (hit.world) {
        const n = new THREE.Vector3(hit.nx, hit.ny, hit.nz);
        this.fx.impact(hp, n, 0xffd27a);
        this.fx.decals.add(hp, n, def.pellets > 1 ? 0.07 : 0.12);
        if (i === 0) audio.play("impact", hp, 0.6);
      }
    }
    // recoil (everyone)
    const pat = def.pattern[w.recIdx % def.pattern.length] ?? 0;
    w.recIdx++;
    const ar = THREE.MathUtils.lerp(1, 0.72, ads);
    const rv = THREE.MathUtils.degToRad(def.recV) * ar * (0.85 + Math.random() * 0.3);
    const rh = THREE.MathUtils.degToRad(def.recH) * ar * (pat + (Math.random() - 0.5) * 0.6);
    a.rec.pitch += rv;
    a.rec.yaw += rh;
    // sounds
    const loud = def.pellets > 1 ? 60 : def.sound === "sniper" ? 90 : def.sound === "pdw" || def.sound === "smg" ? 50 : 70;
    this.emitSound(a.pos, a.team, loud);
    if (a.isPlayer) {
      audio.shot(def.sound, undefined, 0.9);
      this.vm.fire(ads, def, w.ammo === 0);
      this.shake += 0.015 + def.recV * 0.006;
      this.camDip.v += 0.25 * def.recV * 0.1;
    } else {
      audio.shot(def.sound, a.pos, 1);
      if (a.model && a.model.gun) a.model.recoilKick = 1;
    }
    if (def.mode === "bolt" || def.mode === "pump") { /* viewmodel handles anim */ }
  }

  private muzzleOf(a: Actor, out: THREE.Vector3) {
    if (a.model?.gun) {
      a.model.root.updateMatrixWorld(true);
      return a.model.gun.root.localToWorld(out.copy(a.model.gun.muzzle));
    }
    return this.eye(a, out);
  }

  // ------------------------------------------------------------------ damage
  damage(t: Actor, amount: number, att: Actor | null, o: { head?: boolean; fire?: boolean; pos?: THREE.Vector3; from?: THREE.Vector3; silent?: boolean } = {}) {
    if (!t.alive || t.fx.phase > 0 || this.ended) return;
    if (att && att.team === t.team && att !== t) return;
    let m = t.legend.dmgTaken;
    if (t.legend.id === "rook" && (t.crouchAmt > 0.8 || (Math.hypot(t.vel.x, t.vel.z) < 0.5 && t.onGround))) m *= 0.85;
    if (t.fx.resist > 0) m *= 0.7;
    if (t.fx.sanct > 0) m *= 0.75;
    if (t.markUntil > this.time && att && att.team === t.markTeam) m *= 1.22;
    if (o.fire && t.legend.id === "ember") return;
    amount *= m;
    const hadShield = t.shield > 0;
    let rem = amount;
    if (t.shield > 0) {
      const s = Math.min(t.shield, rem);
      t.shield -= s;
      rem -= s;
    }
    t.hp -= rem;
    t.lastDmgT = this.time;
    t.regenT = 0;
    t.lastAttacker = att;
    t.healT = 0;
    if (att) {
      att.dmgDealt += amount;
      if (att.legend.id === "hex" && att !== t) t.revealUntil[att.team] = Math.max(t.revealUntil[att.team], this.time + 3.5);
      att.ult = Math.min(1, att.ult + amount * 0.0007);
    }
    t.ult = Math.min(1, t.ult + amount * 0.0004);
    const killed = t.hp <= 0;
    if (att && att.isPlayer && t !== att) {
      this.hitSeq++;
      this.hitKind = killed ? "kill" : o.head ? "head" : hadShield && t.shield <= 0 ? "shield" : hadShield ? "shield" : "body";
      audio.tick(killed ? "kill" : o.head ? "head" : hadShield ? "shield" : "hit");
      const sp = (o.pos ?? t.pos).clone().project(this.camera);
      this.dmgNums.push({ id: this.idc++, amt: Math.round(amount), head: !!o.head, x: sp.x * 0.5 + 0.5 + (Math.random() - 0.5) * 0.03, y: -sp.y * 0.5 + 0.5, t: this.time });
      if (this.dmgNums.length > 12) this.dmgNums.shift();
      this.dpsLog.push({ t: this.time, d: amount });
      this.lastDmg = amount;
    }
    if (t.isPlayer) {
      const from = o.from ?? att?.pos ?? t.pos;
      const dx = from.x - t.pos.x, dz = from.z - t.pos.z;
      const camYaw = t.yaw + t.rec.yaw;
      const ang = Math.atan2(dx, -dz) - (-camYaw) * 0 - (camYaw * -1) * 0;
      // angle relative to view: forward = (-sin y, -cos y)
      const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
      const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
      const len = Math.hypot(dx, dz) || 1;
      const rel = Math.atan2((dx * rx + dz * rz) / len, (dx * fx + dz * fz) / len);
      void ang;
      this.inds.push({ id: this.idc++, ang: rel, t: this.time });
      if (this.inds.length > 6) this.inds.shift();
      audio.play(hadShield && t.shield <= 0 ? "shieldbreak" : "hurt", undefined, 0.8);
      this.shake += Math.min(0.08, amount * 0.003);
      this.vm.hit(Math.sign(rel) || 1);
      this.camRoll += (Math.random() - 0.5) * 0.03;
      t.rec.pitch += 0.01 * Math.min(4, amount / 8);
      t.rec.yaw += (Math.random() - 0.5) * 0.01 * Math.min(4, amount / 8);
    } else if (!o.silent) {
      t.model && this.fx.burst(o.pos ?? t.pos, hadShield && t.shield > 0 ? 0x58b8ff : 0xff5a4a, 3, 2, 0.07, 0.25);
    }
    if (t.brain) t.brain.onDamaged(att, amount, o.from);
    if (t.kind === "decoy") { this.killActor(t, att, o); return; }
    if (killed) this.killActor(t, att, o);
  }

  heal(t: Actor, hp: number, sh = 0) {
    if (!t.alive) return;
    t.hp = Math.min(t.maxHp, t.hp + hp);
    t.shield = Math.min(t.maxShield + (t.fx.overshield > 0 ? 30 : 0), t.shield + sh);
  }

  killActor(t: Actor, att: Actor | null, o: { head?: boolean; fire?: boolean } = {}) {
    if (!t.alive) return;
    t.alive = false;
    t.hp = 0;
    t.deadT = 0;
    t.deaths++;
    t.healT = 0;
    t.sliding = false;
    t.weapon.reloading = false;
    if (t.kind === "decoy" || t.kind === "turret") {
      this.fx.burst(t.pos.clone().add(new THREE.Vector3(0, 1, 0)), t.legend.accent, 18, 5, 0.12, 0.6);
      audio.play(t.kind === "turret" ? "explosion" : "unphase", t.pos, 0.5);
      this.removeActor(t);
      return;
    }
    audio.play("death", t.pos, 0.6);
    // Sera beacon
    if (t.fx.beacon > 0 && t.legend.id === "sera") {
      t.fx.beacon = 0;
      t.alive = true; t.deadT = -1; t.deaths--;
      t.hp = t.maxHp * 0.7; t.shield = t.maxShield * 0.5;
      this.fx.ring(t.pos, 0x3dffb0, 3);
      this.fx.burst(t.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0x3dffb0, 30, 6, 0.15, 0.8);
      audio.play("heal", t.pos);
      if (t.isPlayer) this.notify("¡Segunda oportunidad activada!", "#3dffb0");
      return;
    }
    if (att && att !== t) {
      att.kills++;
      if (att.legend.id === "ember") {
        this.heal(att, 20);
        this.fx.burst(att.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xff8a1f, 14, 3, 0.1, 0.5);
      }
      if (att.team === 0 || att.team === 1) this.score[att.team]++;
      att.ult = Math.min(1, att.ult + 0.08);
    }
    if (att?.isPlayer) {
      this.notify(`ELIMINASTE A ${t.name}${o.head ? "  ⌖" : ""}`, "#ffd23a");
    } else if (t.isPlayer) {
      this.notify(`${att?.name ?? "?"} te eliminó`, "#ff6a5a");
    } else if (att) {
      this.notify(`${att.name} ▸ ${t.name}`, att.team === 0 ? "#7fd0ff" : "#ff8a7a");
    }
    if (t.isPlayer) {
      this.killerName = att && att !== t ? `${att.name} · ${att.legend.name}` : "";
      t.respawnT = 5;
      this.vm.cancelReload();
      this.killcam = 0;
    } else if (t.kind === "dummy") {
      this.dummyTimers.push({ actor: t, t: 1.8 });
    } else {
      t.respawnT = 4.5;
    }
    this.emitSound(t.pos, -1, 20);
  }

  respawn(a: Actor) {
    const sp = this.layout.spawns[a.team === 0 ? 0 : 1];
    // choose the spawn farthest from enemies
    let best = sp[0], bs = -1;
    for (const s of sp) {
      let md = 1e9;
      for (const e of this.actors) if (e.alive && e.team !== a.team) md = Math.min(md, Math.hypot(e.pos.x - s.x, e.pos.z - s.z));
      md += Math.random() * 8;
      if (md > bs) { bs = md; best = s; }
    }
    a.pos.copy(best);
    a.vel.set(0, 0, 0);
    a.alive = true;
    a.deadT = -1;
    a.hp = a.maxHp;
    a.shield = a.maxShield;
    a.fx = {};
    a.weapons.forEach((w) => { w.ammo = w.def.mag; w.reloading = false; w.cd = 0; });
    a.cur = 0;
    a.yaw = a.team === 0 ? 0 : Math.PI;
    a.pitch = 0;
    a.rec.pitch = a.rec.yaw = 0;
    a.crouchAmt = 0;
    a.h = 1.8;
    a.healT = 0;
    a.lastAttacker = null;
    if (a.model) { a.model.root.rotation.x = 0; a.model.setWeapon(a.weapon.def); a.model.setAlpha(1); a.model.root.visible = true; }
    if (a.isPlayer) { this.vm.equip(a.weapon.def, true); this.killcam = 0; }
    if (a.brain) a.brain.reset();
    this.fx.ring(a.pos, a.legend.accent, 2);
  }

  // ------------------------------------------------------------------ abilities
  tryAbility(a: Actor, slot: "q" | "e" | "x"): boolean {
    if (!a.alive || a.fx.phase > 0 || this.ended) return false;
    const L = a.legend;
    if (slot === "x") {
      if (a.ult < 1) { if (a.isPlayer) { audio.play("click"); this.notify("Definitiva no disponible", "#9fb4d0"); } return false; }
    } else if (a.cd[slot] > 0) {
      if (a.isPlayer) audio.play("click");
      return false;
    }
    const ok = castAbility(this, a, slot);
    if (!ok) return false;
    const prac = this.mode === "practice" ? 0.35 : 1;
    if (slot === "x") a.ult = 0;
    else a.cd[slot] = L[slot].cd * prac;
    if (a.isPlayer) {
      const style = slot === "x" ? "ult" : (L.id === "ember" && slot === "q") || (L.id === "sera" && slot === "e") || (L.id === "wisp" && slot === "q") ? "throw" : (L.id === "blitz" && slot === "e") || (L.id === "hex" && slot === "e") || (L.id === "rook" && slot === "e") ? "place" : "use";
      this.vm.startCast(style, slot === "x" ? 1.0 : style === "throw" ? 0.55 : style === "place" ? 0.6 : 0.5);
      audio.play(slot === "x" ? "ult" : "whoosh");
      if (slot === "x") this.shake += 0.05;
    }
    return true;
  }

  useHeal(a: Actor): boolean {
    if (a.healCd > 0 || a.healT > 0 || (a.hp >= a.maxHp && a.shield >= a.maxShield)) return false;
    a.healT = 3.0;
    return true;
  }

  private interact() {
    if (this.nearPickup < 0) return;
    const pk = this.pickups[this.nearPickup];
    const p = this.player;
    const w = makeW(pk.def);
    // replace current slot unless already the same in other slot
    const other = 1 - p.cur;
    if (p.weapons[other].def.id === pk.def.id) { this.switchWeapon(p, other); return; }
    p.weapons[p.cur] = w;
    this.vm.equip(pk.def);
    audio.play("draw");
    p.swapT = pk.def.swap + 0.1;
    this.notify(`Equipado: ${pk.def.name}`, "#ffd23a");
  }

  // ------------------------------------------------------------------ simulation
  private playerControl(dt: number) {
    const p = this.player;
    if (!p.alive) { p.input.fire = false; p.input.wish.set(0, 0, 0); return; }
    // keyboard look
    const kl = (this.keys.has("ArrowLeft") ? 1 : 0) - (this.keys.has("ArrowRight") ? 1 : 0);
    const ku = (this.keys.has("ArrowUp") ? 1 : 0) - (this.keys.has("ArrowDown") ? 1 : 0);
    let dx = this.lookDX, dy = this.lookDY;
    dx -= kl * 600 * dt;
    dy -= ku * 400 * dt;
    const zoom = THREE.MathUtils.lerp(1, Math.pow(p.weapon.def.zoom, 0.85), p.adsAmt);
    const k = 0.0022 * this.sens / zoom;
    const dyaw = -dx * k, dpitch = -dy * k;
    p.yaw += dyaw;
    p.pitch = THREE.MathUtils.clamp(p.pitch + dpitch, -1.5, 1.5);
    // recoil absorb
    if (dpitch < 0 && p.rec.pitch > 0) { const ab = Math.min(p.rec.pitch, -dpitch); p.rec.pitch -= ab; p.pitch += ab; }
    if (dyaw !== 0 && p.rec.yaw * dyaw < 0) { const ab = Math.min(Math.abs(p.rec.yaw), Math.abs(dyaw)); const sg = Math.sign(p.rec.yaw); p.rec.yaw -= sg * ab; p.yaw += sg * ab; }
    // recoil recovery
    const firing = this.time - p.weapon.lastShot < 0.12;
    if (!firing) {
      const r = 1 - Math.exp(-dt * 7);
      p.rec.pitch -= p.rec.pitch * r;
      p.rec.yaw -= p.rec.yaw * r;
    }
    const inp = p.input;
    const f = (this.keys.has("KeyW") ? 1 : 0) - (this.keys.has("KeyS") ? 1 : 0);
    const s = (this.keys.has("KeyD") ? 1 : 0) - (this.keys.has("KeyA") ? 1 : 0);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    inp.wish.set(fx * f + rx * s, 0, fz * f + rz * s);
    if (inp.wish.lengthSq() > 1) inp.wish.normalize();
    inp.sprint = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    inp.crouch = this.keys.has("KeyC") || this.keys.has("ControlLeft");
    inp.fire = this.mouse.l;
    inp.ads = this.mouse.r;
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    inp.jump = this.jumpBuf > 0 || this.keys.has("Space");
  }

  private moveActor(a: Actor, dt: number) {
    const inp = a.input;
    const def = a.weapon.def;
    const hsp = Math.hypot(a.vel.x, a.vel.z);
    const wlen = inp.wish.length();
    // crouch / slide
    a.slideCd = Math.max(0, a.slideCd - dt);
    const wantsCrouch = inp.crouch;
    if (wantsCrouch && !a.crouchPrev && a.onGround && hsp > 6.2 && !a.sliding && a.slideCd <= 0 && a.fx.dash <= 0) {
      a.sliding = true;
      a.slideT = 0;
      a.slideDir.set(a.vel.x, 0, a.vel.z).normalize();
      a.slideSpeed = Math.min(12, Math.max(hsp * 1.1, 9) * (a.legend.id === "blitz" ? 1.15 : 1));
      if (a.isPlayer) { audio.play("slide"); this.vm.sPos.y.v -= 0.4; }
      else audio.play("slide", a.pos, 0.5);
    }
    a.crouchPrev = wantsCrouch;
    if (a.sliding) {
      a.slideT += dt;
      // steer
      if (wlen > 0.1) {
        const cross = a.slideDir.x * inp.wish.z - a.slideDir.z * inp.wish.x;
        const ang = THREE.MathUtils.clamp(cross * 1.2, -1, 1) * dt * 1.4;
        const c = Math.cos(ang), s = Math.sin(ang);
        const nx = a.slideDir.x * c - a.slideDir.z * s, nz = a.slideDir.x * s + a.slideDir.z * c;
        a.slideDir.set(nx, 0, nz).normalize();
      }
      a.slideSpeed -= (4.6 + a.slideT * 2.2) * dt;
      a.vel.x = a.slideDir.x * a.slideSpeed;
      a.vel.z = a.slideDir.z * a.slideSpeed;
      if (a.slideSpeed < 3.8 || (!wantsCrouch && a.slideT > 0.3) || !a.onGround && a.slideT > 0.2 && false) { a.sliding = false; a.slideCd = 0.5; }
      if (!a.onGround) { a.slideSpeed -= 3 * dt; }
    }
    // crouch amount
    const crouchTarget = wantsCrouch || a.sliding ? 1 : 0;
    if (crouchTarget === 0 && a.crouchAmt > 0) {
      const test = { x: a.pos.x, y: a.pos.y, z: a.pos.z } as THREE.Vector3;
      if (this.world.overlaps(test, a.r, 1.8)) a.crouchAmt = Math.max(a.crouchAmt, 0.01), (a.input.crouch = true);
      else a.crouchAmt = Math.max(0, a.crouchAmt - dt * 8);
    } else a.crouchAmt = THREE.MathUtils.clamp(a.crouchAmt + (crouchTarget ? dt * 8 : 0), 0, 1);
    a.h = 1.8 - 0.6 * a.crouchAmt;

    // sprint determination
    const fwdDot = wlen > 0 ? (inp.wish.x * -Math.sin(a.yaw) + inp.wish.z * -Math.cos(a.yaw)) / wlen : 0;
    a.sprintLock = Math.max(0, a.sprintLock - dt);
    const ssp = inp.sprint && wlen > 0.1 && fwdDot > (a.isPlayer ? -0.2 : -0.5) && !inp.ads && a.sprintLock <= 0 && a.crouchAmt < 0.4 && !a.sliding && a.healT <= 0;
    a.sprinting = ssp;

    // speed target
    let target = ssp ? SPRINT : WALK;
    if (a.crouchAmt > 0.5) target = CROUCH;
    target = THREE.MathUtils.lerp(target, Math.min(target, 3.6), a.adsAmt);
    target *= def.moveMul * a.legend.moveMul;
    if (a.legend.id === "blitz") target *= 1.0;
    if (a.fx.overclock > 0) target *= 1.3;
    if (a.fx.phase > 0) target *= 1.4;
    if (a.fx.slow > 0) target *= a.slowMul;
    if (a.fx.mark > 0 && a.legend.id === "hex") target *= 1.1;
    if (a.healT > 0) target *= 0.7;
    if (a.fx.cloak > 0) target *= 1.1;

    // dash
    if (a.fx.dash > 0) {
      const sp = 20 * (a.fx.dash / 0.22);
      a.vel.x = a.dashDir.x * Math.max(10, sp);
      a.vel.z = a.dashDir.z * Math.max(10, sp);
    } else if (!a.sliding) {
      if (a.onGround) {
        // friction
        const sp = Math.hypot(a.vel.x, a.vel.z);
        if (sp > 0.001) {
          const drop = Math.max(sp, 2.5) * 10.5 * dt * (wlen > 0.1 ? 0.6 : 1);
          const ns = Math.max(0, sp - drop) / sp;
          a.vel.x *= ns; a.vel.z *= ns;
        }
        if (wlen > 0.01) {
          const wd = _v.copy(inp.wish).normalize();
          const cur = a.vel.x * wd.x + a.vel.z * wd.z;
          const add = target * Math.min(1, wlen) - cur;
          if (add > 0) {
            const ac = Math.min(add, 11 * target * dt);
            a.vel.x += wd.x * ac; a.vel.z += wd.z * ac;
          }
        }
      } else if (wlen > 0.01) {
        const wd = _v.copy(inp.wish).normalize();
        const cur = a.vel.x * wd.x + a.vel.z * wd.z;
        const add = target * Math.min(1, wlen) - cur;
        if (add > 0) {
          const ac = Math.min(add, 9 * dt * target * 0.55);
          a.vel.x += wd.x * ac; a.vel.z += wd.z * ac;
        }
      }
    }
    // jump
    a.jumpCd = Math.max(0, a.jumpCd - dt);
    if (inp.jump && a.onGround && a.jumpCd <= 0) {
      a.vel.y = 7.5;
      a.jumpCd = 0.18;
      a.onGround = false;
      if (a.sliding) { a.sliding = false; a.slideCd = 0.2; a.vel.x *= 1.08; a.vel.z *= 1.08; }
      if (a.isPlayer) { this.vm.jump(); audio.play("jump"); this.jumpBuf = 0; }
    }
    // gravity
    a.vel.y -= GRAV * dt * (a.fx.dash > 0 ? 0.3 : 1);
    if (a.vel.y < -40) a.vel.y = -40;
    this.world.moveBody(a, dt);
    if (a.landVel > 4.5) {
      if (a.isPlayer) { audio.play("land"); this.vm.land(a.landVel); this.camDip.v -= a.landVel * 0.35; }
      else audio.play("land", a.pos, 0.5);
      if (a.landVel > 8) this.emitSound(a.pos, a.team, 18);
    }
    // footsteps
    const hs = Math.hypot(a.vel.x, a.vel.z);
    if (a.onGround && hs > 2.4 && !a.sliding && a.crouchAmt < 0.5) {
      a.stepAcc += hs * dt;
      if (a.stepAcc > 2.1) {
        a.stepAcc = 0;
        if (a.isPlayer) audio.play("step", undefined, a.sprinting ? 0.8 : 0.45);
        else if (a.pos.distanceToSquared(this.player.pos) < 900) audio.play("step", a.pos, a.sprinting ? 0.8 : 0.45);
        if (a.legend.id !== "wisp") this.emitSound(a.pos, a.team, a.sprinting ? 17 : 9);
      }
    }
    // slide dust
    if (a.sliding && Math.random() < 0.5) {
      this.fx.smoke.spawn(_v.copy(a.pos).add(_v2.set((Math.random() - 0.5) * 0.4, 0.1, (Math.random() - 0.5) * 0.4)), _v3.set(-a.slideDir.x * 1.5, 0.8, -a.slideDir.z * 1.5), 0.25, 0.6, 0x8a7a6a, 0x3a342e, -0.3, 1.5, 1.2);
    }
  }

  private updateStatus(a: Actor, dt: number) {
    for (const k in a.fx) {
      if (a.fx[k] > 0) { a.fx[k] -= dt; if (a.fx[k] <= 0) a.fx[k] = 0; }
    }
    a.cd.q = Math.max(0, a.cd.q - dt);
    a.cd.e = Math.max(0, a.cd.e - dt);
    a.healCd = Math.max(0, a.healCd - dt);
    const prac = this.mode === "practice" ? 4 : 1;
    if (a.ult < 1) {
      const before = a.ult;
      a.ult = Math.min(1, a.ult + (dt / a.legend.x.cd) * prac);
      if (before < 1 && a.ult >= 1 && a.isPlayer) { audio.play("ultready"); this.notify("¡DEFINITIVA LISTA! — pulsa X", "#ffd23a"); }
    }
    if (a.fx.slow <= 0) a.slowMul = 1;
    // healing item
    if (a.healT > 0) {
      if (a.sprinting || a.input.fire) a.healT = 0;
      else {
        a.healT -= dt;
        if (a.healT <= 0) {
          this.heal(a, 50, 25);
          a.healCd = this.mode === "practice" ? 2 : 22;
          this.fx.burst(a.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0x6aff9a, 16, 3, 0.1, 0.6);
          audio.play("heal", a.isPlayer ? undefined : a.pos, 0.6);
        }
      }
    }
    // heal-over-time statuses
    if (a.fx.regen > 0) {
      const rate = a.fx.regen > 0 ? (a.fx.regenRate ?? 20) : 0;
      this.heal(a, rate * dt, 0);
      if (Math.random() < 0.3) this.fx.add.spawn(_v.copy(a.pos).add(_v2.set((Math.random() - 0.5) * 0.6, Math.random() * 1.6, (Math.random() - 0.5) * 0.6)), _v3.set(0, 1.2, 0), 0.12, 0.6, 0x3dffb0, 0x3dffb0);
    }
    if (a.legend.id === "sera" && a.hp < a.maxHp && this.time - a.lastDmgT > 4 && a.alive) this.heal(a, 2 * dt);
    if (a.fx.overclock > 0 && Math.random() < 0.5) {
      this.fx.add.spawn(_v.copy(a.pos).add(_v2.set((Math.random() - 0.5) * 0.5, Math.random() * 1.4, (Math.random() - 0.5) * 0.5)), _v3.set(0, 0, 0), 0.14, 0.35, 0x35e6ff, 0x35e6ff);
    }
  }

  private update(dt: number) {
    this.time += dt;
    const p = this.player;
    this.playerControl(dt);
    this.lastLookDX = this.lookDX;
    this.lastLookDY = this.lookDY;
    this.lookDX = this.lookDY = 0;
    if (p.input.heal && p.alive) this.useHeal(p);
    // sounds expiry
    while (this.sounds.length && this.time - this.sounds[0].t > 1) this.sounds.shift();

    for (const a of [...this.actors]) {
      if (!a.alive) {
        a.deadT += dt;
        if (a.model) a.model.pose({ t: this.time, speed: 0, crouch: 0, pitch: 0, sprint: false, dead: a.deadT });
        if (a.respawnT > 0 && a.kind !== "dummy") {
          a.respawnT -= dt;
          if (a.respawnT <= 0 && !this.ended) this.respawn(a);
        }
        if (a.model && a.kind === "bot" && a.deadT > 4) a.model.root.visible = false;
        if (a.isPlayer) {
          this.killcam += dt;
          // fall to ground, still apply gravity
          a.vel.x *= 0.9; a.vel.z *= 0.9;
          this.world.moveBody(a, dt);
        }
        continue;
      }
      this.updateStatus(a, dt);
      if (a.kind === "bot" && a.brain) a.brain.update(dt);
      if (a.kind === "dummy") {
        if (a.dummy) {
          const d = a.dummy;
          a.pos.x += d.dir * d.speed * dt;
          if (a.pos.x > d.x1) d.dir = -1;
          if (a.pos.x < d.x0) d.dir = 1;
          if (Math.random() < dt * 0.4) d.dir *= -1;
          a.vel.set(d.dir * d.speed, 0, 0);
        }
        continue;
      }
      if (a.kind === "turret") continue;
      if (a.kind === "decoy") {
        const sp = 5.6;
        a.vel.x = a.dashDir.x * sp; a.vel.z = a.dashDir.z * sp;
        a.vel.y -= GRAV * dt;
        this.world.moveBody(a, dt);
        a.life -= dt;
        if (a.life <= 0) { this.fx.burst(a.pos.clone().add(new THREE.Vector3(0, 1, 0)), a.legend.accent, 14, 4, 0.1, 0.5); this.removeActor(a); }
        continue;
      }
      // regular actors
      const n = Math.max(1, Math.ceil(dt / 0.0125));
      for (let i = 0; i < n; i++) this.moveActor(a, dt / n);
      // ads
      const w = a.weapon.def;
      const adsT = a.input.ads && !a.sprinting && !a.weapon.reloading && a.swapT <= 0 && !a.sliding && a.healT <= 0 && !a.sprintLockAds ? 1 : 0;
      const at = Math.max(0.05, w.adsTime * (a.legend.id === "blitz" ? 1 : 1));
      a.adsAmt = THREE.MathUtils.clamp(a.adsAmt + (adsT ? dt / at : -dt / (at * 0.8)), 0, 1);
      this.updateWeapon(a, dt);
      // reload progress hud
    }

    // pad / effect updates
    for (let i = this.effects.length - 1; i >= 0; i--) {
      if (!this.effects[i].update(dt)) { this.effects[i].dispose(); this.effects.splice(i, 1); }
    }
    // dummies respawn
    for (let i = this.dummyTimers.length - 1; i >= 0; i--) {
      const d = this.dummyTimers[i];
      d.t -= dt;
      if (d.t <= 0) {
        const a = d.actor;
        a.alive = true; a.deadT = -1; a.hp = a.maxHp; a.shield = a.maxShield; a.fx = {};
        a.pos.copy(a.spawnPos);
        if (a.model) a.model.root.rotation.x = 0;
        this.dummyTimers.splice(i, 1);
        this.fx.ring(a.pos, 0xffa21f, 1.5);
      }
    }

    this.updateWorldObjects(dt);
    // mode logic
    if (this.mode === "tdm" && !this.ended) {
      this.timeLeft -= dt;
      if (this.score[0] >= this.target || this.score[1] >= this.target || this.timeLeft <= 0) {
        const win = this.score[0] >= this.score[1];
        this.ended = { win, score: [this.score[0], this.score[1]], kills: p.kills, deaths: p.deaths };
        if (document.pointerLockElement === this.canvas) document.exitPointerLock();
        this.banner = { text: win ? "¡VICTORIA!" : "DERROTA", sub: `${this.score[0]} — ${this.score[1]}`, id: this.idc++ };
        this.bannerT = 99;
      }
    }
    // cleanup lists
    this.dmgNums = this.dmgNums.filter((d) => this.time - d.t < 0.9);
    this.inds = this.inds.filter((d) => this.time - d.t < 1.6);
    this.feed = this.feed.filter((d) => this.time - d.t < 6);
    this.dpsLog = this.dpsLog.filter((d) => this.time - d.t < 5);
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner = null; }
    this.shake = Math.max(0, this.shake - dt * 0.5);
    this.shake *= Math.exp(-dt * 6);
    this.camRoll *= Math.exp(-dt * 8);
    this.fovKick *= Math.exp(-dt * 6);
    // camera dip spring
    this.camDip.v += (-120 * this.camDip.x - 14 * this.camDip.v) * dt;
    this.camDip.x += this.camDip.v * dt;
    // pickups prompt
    this.prompt = null;
    this.nearPickup = -1;
    if (this.mode === "practice" && p.alive) {
      let best = 3.2;
      this.pickups.forEach((pk, i) => {
        const d = Math.hypot(pk.pos.x - p.pos.x, pk.pos.z - p.pos.z);
        if (d < best) { best = d; this.nearPickup = i; }
      });
      if (this.nearPickup >= 0) this.prompt = `[F] Equipar ${this.pickups[this.nearPickup].def.name}`;
    }
    // wisp alert
    // dummies ok
    this.pings = 0;
    // reveal ghosts
    for (const a of this.actors) {
      if (!a.model) continue;
      const vis = a.team !== p.team && a.alive && (a.revealUntil[p.team] > this.time);
      a.model.setGhost(vis, 0xff4a3a);
    }
    // player ads auto handled above (player is in actors)
    this.world.updateSun(p.pos);
    this.audioListener();
    this.statusList = this.buildStatuses();
  }

  private audioListener() {
    const p = this.player;
    audio.setListener(_v.set(p.pos.x, p.pos.y + 1.6, p.pos.z), p.yaw);
  }

  private updateWorldObjects(dt: number) {
    // pedestal guns rotate
    for (const pk of this.pickups) {
      pk.obj.rotation.y += dt * 0.8;
      pk.obj.position.y = 1.55 + Math.sin(this.time * 1.5 + pk.pos.x) * 0.06;
    }
    const camQ = this.camera.quaternion;
    this.fx.update(dt, camQ);
    // actor visuals
    for (const a of this.actors) {
      const m = a.model;
      if (!m) continue;
      m.root.position.copy(a.pos);
      m.root.rotation.y = a.yaw;
      if (a.alive) {
        const sp = Math.hypot(a.vel.x, a.vel.z);
        m.advance(dt, sp);
        m.setWeapon(a.weapon.def);
        // lean from strafing
        const side = a.vel.x * Math.cos(a.yaw) + a.vel.z * -Math.sin(a.yaw);
        m.pose({ t: this.time, speed: sp, crouch: a.crouchAmt, pitch: a.pitch, sprint: a.sprinting, recoil: a.recoilVis, lean: side / 6 });
        if (a.sliding) { m.upper.rotation.x += 0.5; m.hips.position.y -= 0.1; }
        if (a.kind === "turret") m.root.rotation.y = a.yaw;
        // visibility
        let alpha = 1;
        let vis = true;
        if (a.fx.phase > 0) { alpha = a.team === this.player.team ? 0.25 : 0.0; vis = alpha > 0.01; }
        else if (a.fx.cloak > 0) alpha = a.team === this.player.team ? 0.35 : 0.1 + 0.05 * Math.sin(this.time * 10);
        m.root.visible = vis;
        m.setAlpha(alpha);
        if (a.tag && a.tagHp !== a.hp && Math.abs(a.tagHp - a.hp) > 1) this.drawTag(a);
      } else if (a.kind !== "turret") {
        m.root.visible = !(a.kind === "bot" && a.deadT > 4.5) && true;
      }
    }
  }

  private buildStatuses(): HudState["statuses"] {
    const p = this.player;
    const out: HudState["statuses"] = [];
    const add = (k: string, name: string, color: string) => { if (p.fx[k] > 0) out.push({ name, t: p.fx[k], color }); };
    add("overclock", "SOBRECARGA", "#35e6ff");
    add("resist", "AEGIS", "#ffc93a");
    add("cloak", "CAMUFLAJE", "#e14bff");
    add("phase", "FASE", "#8a4cff");
    add("mark", "MARCA DEL CAZADOR", "#b6ff3a");
    add("slow", "RALENTIZADO", "#ff7a5a");
    add("regen", "NANO CURA", "#3dffb0");
    add("sanct", "SANTUARIO", "#3dffb0");
    add("beacon", "SEGUNDA OPORTUNIDAD", "#3dffb0");
    return out;
  }

  // ------------------------------------------------------------------ render
  private render(dt: number) {
    const p = this.player;
    const cam = this.camera;
    const w = p.weapon.def;
    // camera position
    const eyeBase = p.alive ? p.eyeH : 0.35;
    this.eyeSmooth = this.eyeSmooth === 0 ? eyeBase : THREE.MathUtils.lerp(this.eyeSmooth, eyeBase, 1 - Math.exp(-dt * 16));
    cam.position.set(p.pos.x, p.pos.y + this.eyeSmooth + this.camDip.x * 0.15, p.pos.z);
    // fov
    const ar = cam.aspect;
    const baseV = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.hfov) / 2) / ar);
    let zoom = THREE.MathUtils.lerp(1, w.zoom, p.adsAmt * p.adsAmt * (3 - 2 * p.adsAmt));
    this.scopeZoom = zoom;
    let fov = 2 * Math.atan(Math.tan(baseV / 2) / zoom);
    const sprintK = p.sprinting ? 0.06 : 0;
    this.sprintFov = THREE.MathUtils.lerp(this.sprintFov, sprintK + (p.fx.dash > 0 ? 0.2 : 0) + (p.fx.phase > 0 ? 0.15 : 0) + (p.fx.overclock > 0 ? 0.05 : 0), 1 - Math.exp(-dt * 8));
    fov *= 1 + this.sprintFov + this.fovKick;
    cam.fov = THREE.MathUtils.radToDeg(fov);
    cam.updateProjectionMatrix();
    // rotation
    const sh = this.shake;
    const roll = this.camRoll + (p.sliding ? 0.045 : 0) + (p.alive ? 0 : Math.min(1.1, this.killcam * 2) * 0.6) + (p.onGround ? -(this.strafeV()) * 0.012 : 0);
    this.rollSmooth = THREE.MathUtils.lerp(this.rollSmooth, roll, 1 - Math.exp(-dt * 12));
    cam.rotation.set(
      p.pitch + p.rec.pitch + (Math.random() - 0.5) * sh * 0.6 + this.camDip.x * 0.01,
      p.yaw + p.rec.yaw + (Math.random() - 0.5) * sh * 0.6,
      this.rollSmooth + (Math.random() - 0.5) * sh * 0.4,
      "YXZ",
    );
    // viewmodel
    const hsp = Math.hypot(p.vel.x, p.vel.z);
    const strafe = p.vel.x * Math.cos(p.yaw) + p.vel.z * -Math.sin(p.yaw);
    const scoped = (w.spec.sight === "scope" || w.spec.sight === "scopeLow") && p.adsAmt > 0.88;
    this.vm.update(this.paused ? 0 : dt, {
      speed: hsp, sprint: p.sprinting, crouch: p.crouchAmt, sliding: p.sliding, onGround: p.onGround, vy: p.vel.y,
      lookDX: this.lastLookDX, lookDY: this.lastLookDY, ads: p.adsAmt, strafe: strafe / 6,
      hidden: !p.alive || p.fx.phase > 0 || scoped,
    });
    this.lastLookDX = 0; this.lastLookDY = 0;
    this.renderer.clear();
    this.renderer.render(this.world.scene, cam);
    if (p.alive) {
      this.renderer.clearDepth();
      this.renderer.render(this.vm.scene, this.vm.camera);
    }
  }
  eyeSmooth = 0;
  sprintFov = 0;
  rollSmooth = 0;
  lastLookDX = 0;
  lastLookDY = 0;
  private strafeV() {
    const p = this.player;
    return (p.vel.x * Math.cos(p.yaw) + p.vel.z * -Math.sin(p.yaw)) / 6;
  }

  // ------------------------------------------------------------------ HUD
  emitHud() {
    const p = this.player;
    const w = p.weapon;
    const def = w.def;
    const sniper = def.spec.sight === "scope";
    const scopeLow = def.spec.sight === "scopeLow";
    const spread = THREE.MathUtils.lerp(def.hip, def.ads, p.adsAmt) * (1 + Math.min(1.2, Math.hypot(p.vel.x, p.vel.z) / 8) * 0.6 + (p.onGround ? 0 : 1.2)) + w.heat * 0.9;
    const L = p.legend;
    const dpsTotal = this.dpsLog.reduce((s, d) => s + d.d, 0);
    const dpsWin = this.dpsLog.length ? Math.max(1, Math.min(5, this.time - this.dpsLog[0].t)) : 1;
    const roster = this.actors.filter((a) => a.team === 0 && (a.kind === "bot" || a.kind === "player")).map((a) => ({ name: a.name, legend: a.legend.id, hp: a.hp + a.shield, max: a.maxHp + a.maxShield, alive: a.alive, self: a.isPlayer }));
    const board = this.actors.filter((a) => a.kind === "bot" || a.kind === "player").map((a) => ({ name: a.name, legend: a.legend.id, team: a.team, kills: a.kills, deaths: a.deaths, self: a.isPlayer }));
    const h: HudState = {
      mode: this.mode,
      hp: Math.max(0, p.hp), maxHp: p.maxHp, sh: Math.max(0, p.shield), maxSh: p.maxShield,
      wName: def.name, wIdx: p.cur, ammo: w.ammo, mag: def.mag, reloading: w.reloading, reloadP: w.reloading ? Math.min(1, w.relT / w.relDur) : 0,
      weapons: p.weapons.map((x) => ({ name: x.def.name, id: x.def.id })),
      q: { cd: p.cd.q, max: p.cdMax.q * (this.mode === "practice" ? 0.35 : 1) }, e: { cd: p.cd.e, max: p.cdMax.e * (this.mode === "practice" ? 0.35 : 1) }, x: { charge: p.ult },
      legend: L.id,
      cross: Math.min(60, 6 + spread * 5.5), scoped: (sniper || scopeLow) && p.adsAmt > 0.9, scopeZoom: this.scopeZoom, ads: p.adsAmt, sniper, scopeLow,
      hit: { seq: this.hitSeq, kind: this.hitKind },
      dmg: this.dmgNums, ind: this.inds, feed: this.feed,
      score: this.score, target: this.target, timeLeft: Math.max(0, this.timeLeft),
      alive: p.alive, respawn: Math.max(0, p.respawnT), killer: this.killerName,
      prompt: this.prompt, banner: this.banner,
      phase: p.fx.phase > 0, cloak: p.fx.cloak > 0, alert: p.alertUntil > this.time && L.id === "wisp",
      statuses: this.statusList,
      dps: { total: dpsTotal, dps: dpsTotal / dpsWin, last: this.lastDmg },
      roster, board,
      paused: this.paused && !this.ended, locked: this.locked, ended: this.ended,
      healing: p.healT > 0 ? 1 - p.healT / 3 : 0, healReady: p.healCd <= 0, healCd: p.healCd,
      fps: this.fps, speed: Math.hypot(p.vel.x, p.vel.z), pings: this.pings,
    };
    this.onHud(h);
  }

  // ------------------------------------------------------------------ minimap
  attachMinimap(c: HTMLCanvasElement | null) {
    this.minimap = c;
  }
  private buildMinimapStatic() {
    const b = this.layout.bounds;
    const ppm = 4;
    const c = document.createElement("canvas");
    c.width = (b.x1 - b.x0) * ppm;
    c.height = (b.z1 - b.z0) * ppm;
    const g = c.getContext("2d")!;
    g.fillStyle = "#10151f";
    g.fillRect(0, 0, c.width, c.height);
    for (const bd of this.layout.boxes) {
      if (!bd.solid && !bd.mat.startsWith("floor")) continue;
      if (bd.y0 > 1) {
        // roofs / lintels drawn faint
        if (bd.mat === "roof") { g.fillStyle = "rgba(90,110,140,0.25)"; g.fillRect((bd.x0 - b.x0) * ppm, (bd.z0 - b.z0) * ppm, (bd.x1 - bd.x0) * ppm, (bd.z1 - bd.z0) * ppm); }
        continue;
      }
      g.fillStyle = bd.y1 < 1.4 ? "#4a5a74" : "#8fa3c2";
      if (!bd.solid) g.fillStyle = "#18202e";
      g.fillRect((bd.x0 - b.x0) * ppm, (bd.z0 - b.z0) * ppm, (bd.x1 - bd.x0) * ppm, (bd.z1 - bd.z0) * ppm);
    }
    this.mmStatic = c;
  }
  private drawMinimap() {
    const c = this.minimap;
    if (!c || !this.mmStatic) return;
    const g = c.getContext("2d")!;
    const S = c.width;
    const ppm = 4;
    const view = 38; // metres radius
    const sc = S / 2 / view;
    const p = this.player;
    const b = this.layout.bounds;
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 1, 0, 7);
    g.clip();
    g.fillStyle = "#0b0f17";
    g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.rotate(p.yaw);
    g.scale(sc / ppm, sc / ppm);
    g.drawImage(this.mmStatic, -(p.pos.x - b.x0) * ppm, -(p.pos.z - b.z0) * ppm);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.translate(S / 2, S / 2);
    g.rotate(p.yaw);
    const dot = (x: number, z: number, col: string, r: number) => {
      const dx = (x - p.pos.x) * sc, dz = (z - p.pos.z) * sc;
      const d = Math.hypot(dx, dz);
      let px = dx, pz = dz;
      if (d > S / 2 - 6) { px = (dx / d) * (S / 2 - 6); pz = (dz / d) * (S / 2 - 6); }
      g.fillStyle = col;
      g.beginPath(); g.arc(px, pz, r, 0, 7); g.fill();
    };
    for (const a of this.actors) {
      if (a === p || !a.alive) continue;
      if (a.team === p.team && a.kind === "bot") dot(a.pos.x, a.pos.z, "#58c8ff", 4);
      else if (a.team !== p.team) {
        const shown = a.revealUntil[p.team] > this.time || (a.kind !== "dummy" && this.time - a.weapon.lastShot < 0.8 && Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) < 60);
        if (shown) dot(a.pos.x, a.pos.z, "#ff4a3a", 4);
      }
    }
    g.restore();
    // player arrow
    g.save();
    g.translate(S / 2, S / 2);
    g.fillStyle = "rgba(255,255,255,0.14)";
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, S / 2, -Math.PI / 2 - 0.9, -Math.PI / 2 + 0.9); g.closePath(); g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 6); g.lineTo(0, 3); g.lineTo(-5, 6); g.closePath(); g.fill();
    g.restore();
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.lineWidth = 2;
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 1, 0, 7); g.stroke();
  }
}

export type { WState };
void rayN;
