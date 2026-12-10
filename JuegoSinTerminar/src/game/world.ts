import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type MatKey = "ground" | "wall" | "wall2" | "metal" | "crate" | "contR" | "contB" | "contY" | "contG" | "roof" | "floorIn" | "neonC" | "neonO" | "neonP" | "neonG";

export interface BoxDef {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
  mat: MatKey;
  solid: boolean;
}
export interface Box { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
export interface DynBox extends Box { team: number; mesh?: THREE.Object3D; id: number }

export interface Layout {
  name: string;
  boxes: BoxDef[];
  bounds: { x0: number; x1: number; z0: number; z1: number };
  spawns: [THREE.Vector3[], THREE.Vector3[]];
  lights: { x: number; y: number; z: number; color: number; intensity: number; dist: number }[];
  labels: { text: string; x: number; y: number; z: number; color: string }[];
  hot: THREE.Vector2[]; // interesting points for bots to travel to
}

type Gap = [number, number, number?, number?]; // a, b, bottom, top

class LB {
  boxes: BoxDef[] = [];
  constructor(public sym: boolean) {}
  add(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, mat: MatKey, solid = true) {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    this.boxes.push({ x0, y0, z0, x1, y1, z1, mat, solid });
    if (this.sym) this.boxes.push({ x0: -x1, y0, z0: -z1, x1: -x0, y1, z1: -z0, mat, solid });
  }
  c(cx: number, cz: number, w: number, d: number, h: number, mat: MatKey, y0 = 0, solid = true) {
    this.add(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, y0, y0 + h, mat, solid);
  }
  wallX(xa: number, xb: number, z: number, t: number, h: number, mat: MatKey, gaps: Gap[] = []) {
    const gs = [...gaps].sort((a, b) => a[0] - b[0]);
    let cur = xa;
    for (const g of gs) {
      const bot = g[2] ?? 0, top = g[3] ?? 2.9;
      if (g[0] > cur) this.add(cur, z - t / 2, g[0], z + t / 2, 0, h, mat);
      if (bot > 0) this.add(g[0], z - t / 2, g[1], z + t / 2, 0, bot, mat);
      this.add(g[0], z - t / 2, g[1], z + t / 2, top, h, mat);
      cur = g[1];
    }
    if (cur < xb) this.add(cur, z - t / 2, xb, z + t / 2, 0, h, mat);
  }
  wallZ(za: number, zb: number, x: number, t: number, h: number, mat: MatKey, gaps: Gap[] = []) {
    const gs = [...gaps].sort((a, b) => a[0] - b[0]);
    let cur = za;
    for (const g of gs) {
      const bot = g[2] ?? 0, top = g[3] ?? 2.9;
      if (g[0] > cur) this.add(x - t / 2, cur, x + t / 2, g[0], 0, h, mat);
      if (bot > 0) this.add(x - t / 2, g[0], x + t / 2, g[1], 0, bot, mat);
      this.add(x - t / 2, g[0], x + t / 2, g[1], top, h, mat);
      cur = g[1];
    }
    if (cur < zb) this.add(x - t / 2, cur, x + t / 2, zb, 0, h, mat);
  }
  building(
    cx: number, cz: number, w: number, d: number, h: number, mat: MatKey,
    doors: { s: "n" | "s" | "e" | "w"; o: number; w: number; win?: boolean }[],
    neon: MatKey | null = null, roofHole: { w: number; d: number } | null = null,
  ) {
    const t = 0.6;
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const mk = (side: string, axisC: number): Gap[] =>
      doors.filter((q) => q.s === side).map((q): Gap => (q.win ? [axisC + q.o - q.w / 2, axisC + q.o + q.w / 2, 1.0, 2.5] : [axisC + q.o - q.w / 2, axisC + q.o + q.w / 2, 0, 2.9]));
    this.wallX(x0, x1, z0 + t / 2, t, h, mat, mk("n", cx));
    this.wallX(x0, x1, z1 - t / 2, t, h, mat, mk("s", cx));
    this.wallZ(z0 + t, z1 - t, x0 + t / 2, t, h, mat, mk("w", cz));
    this.wallZ(z0 + t, z1 - t, x1 - t / 2, t, h, mat, mk("e", cz));
    if (roofHole) {
      const hx = roofHole.w / 2, hz = roofHole.d / 2;
      this.add(x0 - 0.2, z0 - 0.2, x1 + 0.2, cz - hz, h, h + 0.6, "roof");
      this.add(x0 - 0.2, cz + hz, x1 + 0.2, z1 + 0.2, h, h + 0.6, "roof");
      this.add(x0 - 0.2, cz - hz, cx - hx, cz + hz, h, h + 0.6, "roof");
      this.add(cx + hx, cz - hz, x1 + 0.2, cz + hz, h, h + 0.6, "roof");
    } else this.add(x0 - 0.2, z0 - 0.2, x1 + 0.2, z1 + 0.2, h, h + 0.6, "roof");
    this.add(x0 + t, z0 + t, x1 - t, z1 - t, 0, 0.04, "floorIn", false);
    if (neon) {
      const y = h - 0.7;
      this.add(x0 - 0.05, z0 - 0.05, x1 + 0.05, z0, y, y + 0.18, neon, false);
      this.add(x0 - 0.05, z1, x1 + 0.05, z1 + 0.05, y, y + 0.18, neon, false);
      this.add(x0 - 0.05, z0, x0, z1, y, y + 0.18, neon, false);
      this.add(x1, z0, x1 + 0.05, z1, y, y + 0.18, neon, false);
    }
  }
}

export function buildMatchLayout(): Layout {
  // center (not mirrored)
  const C = new LB(false);
  C.building(0, 0, 24, 18, 6.2, "wall2", [
    { s: "n", o: 0, w: 4.5 }, { s: "n", o: -8, w: 3 }, { s: "n", o: 8, w: 3 },
    { s: "s", o: 0, w: 4.5 }, { s: "s", o: -8, w: 3 }, { s: "s", o: 8, w: 3 },
    { s: "e", o: 0, w: 4 }, { s: "w", o: 0, w: 4 },
    { s: "e", o: 5.5, w: 2.6, win: true }, { s: "w", o: -5.5, w: 2.6, win: true },
  ], "neonC", { w: 6, d: 6 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) C.c(sx * 5.5, sz * 3.6, 1.3, 1.3, 6.2, "metal");
  C.c(0, 0, 3.2, 3.2, 2.2, "metal");
  C.c(0, 0, 3.6, 3.6, 0.15, "neonO", 2.2, false);
  C.c(0, 0, 2.2, 2.2, 3.5, "neonC", 2.35, false);
  C.c(-8.5, 0, 0.8, 4.5, 1.1, "wall");
  C.c(8.5, 0, 0.8, 4.5, 1.1, "wall");
  // perimeter
  C.wallX(-62, 62, -61, 2, 10, "wall2");
  C.wallX(-62, 62, 61, 2, 10, "wall2");
  C.wallZ(-60, 60, -61, 2, 10, "wall2");
  C.wallZ(-60, 60, 61, 2, 10, "wall2");
  C.add(-60, 59.85, 60, 60, 7.6, 7.85, "neonP", false);
  C.add(-60, -60, 60, -59.85, 7.6, 7.85, "neonP", false);
  C.add(59.85, -60, 60, 60, 7.6, 7.85, "neonP", false);
  C.add(-60, -60, -59.85, 60, 7.6, 7.85, "neonP", false);

  const S = new LB(true);
  // spawn gate
  S.wallX(-10, -3.5, 44, 0.8, 3.2, "wall2");
  S.wallX(3.5, 10, 44, 0.8, 3.2, "wall2");
  S.c(-6.75, 44, 6.5, 0.2, 0.2, "neonO", 3.2, false);
  S.c(6.75, 44, 6.5, 0.2, 0.2, "neonO", 3.2, false);
  S.c(0, 54, 22, 12, 0.05, "floorIn", 0, false);
  S.c(0, 54, 14, 0.3, 0.06, "neonO", 0.0, false);
  S.c(-16, 49, 2.4, 2.4, 1.2, "crate");
  S.c(16, 49, 2.4, 2.4, 2.4, "crate");
  // warehouse
  S.building(-31, 27, 22, 15, 5.2, "wall", [
    { s: "n", o: -5, w: 3.5 }, { s: "e", o: 0, w: 3.5 }, { s: "s", o: 5, w: 3.5 }, { s: "w", o: -3, w: 3.5 },
    { s: "n", o: 5, w: 3, win: true }, { s: "s", o: -5, w: 3, win: true },
  ], "neonO");
  S.c(-31, 27, 3, 3, 2.4, "crate");
  S.c(-36.5, 23, 4, 0.8, 1.1, "metal");
  S.c(-25.5, 31, 4, 0.8, 1.1, "metal");
  // tower
  S.building(31, 29, 16, 14, 7.2, "wall2", [
    { s: "n", o: 0, w: 3.5 }, { s: "w", o: 2, w: 3.5 }, { s: "s", o: -3, w: 3.5 }, { s: "e", o: 0, w: 3 },
  ], "neonC");
  S.c(35, 32.5, 2.4, 2.4, 1.2, "crate");
  S.c(27, 26, 1.4, 1.4, 4, "metal");
  // containers
  S.c(-8, 16, 12, 2.6, 2.6, "contB");
  S.c(10, 19, 2.6, 12, 2.6, "contR");
  S.c(9, 36, 12, 2.6, 2.6, "contY");
  S.c(9, 36, 12, 2.6, 2.6, "contG", 2.6);
  S.c(-10, 36, 2.6, 10, 2.6, "contR");
  S.c(-52, 14, 2.6, 12, 2.6, "contG");
  S.c(52, 12, 2.6, 12, 2.6, "contB");
  S.c(-50, 40, 10, 2.6, 2.6, "contY");
  S.c(50, 38, 10, 2.6, 2.6, "contR");
  // low walls & crates
  S.c(0, 24, 8, 0.8, 1.1, "wall");
  S.c(-20, 10, 6, 0.8, 1.1, "wall");
  S.c(20, 8, 6, 0.8, 1.1, "wall");
  S.c(0, 12.5, 6, 0.8, 1.1, "metal");
  S.c(-4, 30, 2, 2, 1.1, "crate");
  S.c(4, 31, 1.6, 1.6, 1.6, "crate");
  S.c(-24, 44, 2.4, 2.4, 2.4, "crate");
  S.c(24, 45, 2.4, 2.4, 1.2, "crate");
  S.c(-22, 14, 1.6, 1.6, 5, "metal");
  S.c(22, 14, 1.6, 1.6, 5, "metal");
  S.c(-36, 8, 2.4, 2.4, 1.2, "crate");
  S.c(-38, 10.5, 1.6, 1.6, 1.6, "crate");
  S.c(38, 6, 2.4, 2.4, 2.4, "crate");

  const spawnsA: THREE.Vector3[] = [];
  const spawnsB: THREE.Vector3[] = [];
  for (const [x, z] of [[-8, 53], [-4, 55], [0, 53], [4, 55], [8, 53], [-12, 55], [12, 55]]) {
    spawnsA.push(new THREE.Vector3(x, 0, z));
    spawnsB.push(new THREE.Vector3(-x, 0, -z));
  }
  const hot: THREE.Vector2[] = [];
  for (const [x, z] of [[0, 0], [0, 8], [0, -8], [-31, 27], [31, -27], [31, 29], [-31, -29], [-8, 20], [8, -20], [16, 14], [-16, -14], [-30, 8], [30, -8], [-45, 20], [45, -20], [0, 28], [0, -28], [-20, 40], [20, -40], [10, 28], [-10, -28]])
    hot.push(new THREE.Vector2(x, z));
  return {
    name: "Foundry",
    boxes: [...C.boxes, ...S.boxes],
    bounds: { x0: -60, x1: 60, z0: -60, z1: 60 },
    spawns: [spawnsA, spawnsB],
    lights: [
      { x: 0, y: 4.5, z: 0, color: 0x35e6ff, intensity: 40, dist: 18 },
      { x: -7, y: 4, z: 5, color: 0xff8a1f, intensity: 25, dist: 14 },
      { x: 7, y: 4, z: -5, color: 0xff8a1f, intensity: 25, dist: 14 },
      { x: -31, y: 4, z: 27, color: 0xffb36a, intensity: 30, dist: 18 },
      { x: 31, y: 4, z: -27, color: 0xffb36a, intensity: 30, dist: 18 },
      { x: 31, y: 5, z: 29, color: 0x6ad8ff, intensity: 30, dist: 18 },
      { x: -31, y: 5, z: -29, color: 0x6ad8ff, intensity: 30, dist: 18 },
    ],
    labels: [],
    hot,
  };
}

export function buildPracticeLayout(): Layout {
  const L = new LB(false);
  L.wallX(-44, 44, -76, 2, 10, "wall2");
  L.wallX(-44, 44, 62, 2, 10, "wall2");
  L.wallZ(-75, 61, -43, 2, 10, "wall2");
  L.wallZ(-75, 61, 43, 2, 10, "wall2");
  L.add(-42, 60.9, 42, 61, 7.6, 7.85, "neonC", false);
  L.add(-42, -75, 42, -74.9, 7.6, 7.85, "neonC", false);
  L.add(41.9, -75, 42, 61, 7.6, 7.85, "neonC", false);
  L.add(-42, -75, -41.9, 61, 7.6, 7.85, "neonC", false);
  L.c(0, 53, 30, 14, 0.04, "floorIn", 0, false);
  L.c(0, 46.2, 30, 0.25, 0.05, "neonO", 0, false);
  const labels: Layout["labels"] = [];
  for (const d of [10, 20, 35, 50, 70, 90]) {
    const z = 52 - d;
    L.c(0, z, 84, 0.2, 0.04, "neonC", 0, false);
    L.c(-41.5, z, 0.8, 3, 2.4, "wall2");
    L.c(41.5, z, 0.8, 3, 2.4, "wall2");
    labels.push({ text: `${d} m`, x: -40.8, y: 3.0, z, color: "#35e6ff" });
    labels.push({ text: `${d} m`, x: 40.8, y: 3.0, z, color: "#35e6ff" });
  }
  // weapon wall pedestals
  for (let i = 0; i < 11; i++) {
    const x = -30 + i * 6;
    L.c(x, 58, 1.5, 1.5, 0.9, "metal");
    L.c(x, 58, 1.6, 1.6, 0.06, "neonO", 0.9, false);
  }
  L.add(-40, 61.1, 40, 61.9, 2.5, 7, "wall", false);
  // sparring area left
  L.c(-26, 20, 8, 0.8, 1.1, "wall");
  L.c(-32, 12, 2.4, 2.4, 2.4, "crate");
  L.c(-22, 8, 2.4, 2.4, 1.2, "crate");
  L.building(-28, -6, 12, 10, 4.5, "wall", [
    { s: "e", o: 0, w: 3.5 }, { s: "n", o: -2, w: 3.5 }, { s: "s", o: 2, w: 3.5 }, { s: "w", o: 0, w: 3, win: true },
  ], "neonO");
  L.c(-28, -6, 2, 2, 1.1, "crate");
  // right side
  L.c(26, 18, 12, 2.6, 2.6, "contB");
  L.c(32, 6, 2.6, 8, 2.6, "contR");
  L.c(22, 26, 2, 2, 1.1, "crate");
  L.c(24, -2, 8, 0.8, 1.1, "metal");
  L.c(30, -14, 2.4, 2.4, 2.4, "crate");
  L.c(20, -20, 1.6, 1.6, 5, "metal");
  L.c(-24, -28, 8, 0.8, 1.1, "wall");
  L.c(-18, -36, 2.4, 2.4, 1.2, "crate");

  const A: THREE.Vector3[] = [new THREE.Vector3(0, 0, 52), new THREE.Vector3(-4, 0, 52), new THREE.Vector3(4, 0, 52)];
  const B: THREE.Vector3[] = [new THREE.Vector3(24, 0, 10), new THREE.Vector3(-22, 0, 14), new THREE.Vector3(0, 0, -10)];
  return {
    name: "Campo de Práctica",
    boxes: L.boxes,
    bounds: { x0: -42, x1: 42, z0: -74, z1: 60 },
    spawns: [A, B],
    lights: [{ x: -28, y: 3.8, z: -6, color: 0xffb36a, intensity: 25, dist: 14 }],
    labels,
    hot: [new THREE.Vector2(0, 30), new THREE.Vector2(-24, 14), new THREE.Vector2(24, 10), new THREE.Vector2(0, 0), new THREE.Vector2(-28, -6)],
  };
}

// ---------------------------------------------------------------- textures
function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function speckle(g: CanvasRenderingContext2D, s: number, n: number, a: number) {
  for (let i = 0; i < n; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * a})`;
    g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

function makeTextures() {
  const ground = canvasTex(512, (g, s) => {
    g.fillStyle = "#34343e"; g.fillRect(0, 0, s, s);
    speckle(g, s, 6000, 0.12);
    g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 3;
    g.strokeRect(1, 1, s - 2, s - 2);
    g.strokeStyle = "rgba(255,255,255,0.05)"; g.lineWidth = 2;
    g.strokeRect(5, 5, s - 10, s - 10);
    g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 1;
    for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(Math.random() * s, Math.random() * s); g.lineTo(Math.random() * s, Math.random() * s); g.stroke(); }
  });
  const concrete = canvasTex(512, (g, s) => {
    g.fillStyle = "#9b958c"; g.fillRect(0, 0, s, s);
    speckle(g, s, 7000, 0.1);
    g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, 0, s, 3); g.fillRect(0, 0, 3, s);
    g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(3, 3, s, 2);
    const gr = g.createLinearGradient(0, 0, 0, s);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(30,20,10,0.28)");
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    g.fillStyle = "rgba(40,40,40,0.5)";
    for (const [x, y] of [[20, 20], [s - 20, 20], [20, s - 20], [s - 20, s - 20]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
  });
  const panel = canvasTex(512, (g, s) => {
    g.fillStyle = "#4b5668"; g.fillRect(0, 0, s, s);
    speckle(g, s, 4000, 0.08);
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(0, 0, s, 4); g.fillRect(0, s / 2 - 2, s, 4); g.fillRect(0, 0, 4, s); g.fillRect(s / 2 - 2, 0, 4, s);
    g.fillStyle = "rgba(255,255,255,0.1)";
    g.fillRect(4, 4, s, 2); g.fillRect(4, s / 2 + 2, s, 2);
    g.fillStyle = "rgba(255,200,60,0.85)";
    for (let i = 0; i < 8; i++) { g.save(); g.translate(i * 28 + 10, s - 22); g.rotate(-0.6); g.fillRect(0, 0, 12, 40); g.restore(); }
    g.fillStyle = "rgba(10,10,10,0.9)"; g.fillRect(0, s - 26, s, 3);
    g.fillStyle = "rgba(20,20,30,0.7)";
    for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (const [dx, dy] of [[14, 14], [s / 2 - 14, 14], [14, s / 2 - 14], [s / 2 - 14, s / 2 - 14]]) { g.beginPath(); g.arc(x * s / 2 + dx, y * s / 2 + dy, 3, 0, 7); g.fill(); }
  });
  const metal = canvasTex(256, (g, s) => {
    g.fillStyle = "#5a5f6a"; g.fillRect(0, 0, s, s);
    speckle(g, s, 3000, 0.15);
    g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 4; g.strokeRect(2, 2, s - 4, s - 4);
    g.strokeStyle = "rgba(255,255,255,0.12)"; g.lineWidth = 2; g.strokeRect(8, 8, s - 16, s - 16);
    g.fillStyle = "rgba(0,0,0,0.5)";
    for (const [x, y] of [[16, 16], [s - 16, 16], [16, s - 16], [s - 16, s - 16]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  });
  const crate = canvasTex(256, (g, s) => {
    g.fillStyle = "#c8782a"; g.fillRect(0, 0, s, s);
    speckle(g, s, 2500, 0.18);
    g.fillStyle = "#8a4a14"; g.fillRect(0, 0, s, 22); g.fillRect(0, s - 22, s, 22); g.fillRect(0, 0, 22, s); g.fillRect(s - 22, 0, 22, s);
    g.strokeStyle = "#8a4a14"; g.lineWidth = 16;
    g.beginPath(); g.moveTo(10, 10); g.lineTo(s - 10, s - 10); g.moveTo(s - 10, 10); g.lineTo(10, s - 10); g.stroke();
    g.strokeStyle = "rgba(0,0,0,0.4)"; g.lineWidth = 3; g.strokeRect(1.5, 1.5, s - 3, s - 3);
    g.fillStyle = "#222"; g.fillRect(s / 2 - 28, s / 2 - 8, 56, 16);
    g.fillStyle = "#ffcc3a"; g.fillRect(s / 2 - 24, s / 2 - 4, 48, 8);
  });
  const cont = (col: string) => canvasTex(256, (g, s) => {
    g.fillStyle = col; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 16) { g.fillStyle = "rgba(0,0,0,0.28)"; g.fillRect(x, 0, 4, s); g.fillStyle = "rgba(255,255,255,0.1)"; g.fillRect(x + 4, 0, 3, s); }
    speckle(g, s, 2500, 0.15);
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, 0, s, 6); g.fillRect(0, s - 6, s, 6);
    const gr = g.createLinearGradient(0, 0, 0, s);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(60,30,10,0.3)");
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const floor = canvasTex(256, (g, s) => {
    g.fillStyle = "#23262e"; g.fillRect(0, 0, s, s);
    speckle(g, s, 2000, 0.1);
    g.strokeStyle = "rgba(255,255,255,0.08)"; g.lineWidth = 2; g.strokeRect(0, 0, s, s);
  });
  const sky = canvasTex(256, (g, s) => {
    g.fillStyle = "#101428"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = Math.random() < 0.5 ? "rgba(255,210,130,0.9)" : "rgba(120,220,255,0.8)";
      g.fillRect(Math.floor(Math.random() * 32) * 8 + 2, Math.floor(Math.random() * 64) * 4 + 1, 4, 2);
    }
  });
  return { ground, concrete, panel, metal, crate, floor, sky, contR: cont("#b8362d"), contB: cont("#2f5f9e"), contY: cont("#c9a42a"), contG: cont("#3a8a5c") };
}

const TILE: Record<string, number> = { ground: 8, wall: 4, wall2: 4, metal: 2, crate: 2.4, contR: 2.6, contB: 2.6, contY: 2.6, contG: 2.6, roof: 4, floorIn: 4 };

function boxGeo(b: Box, tile: number): THREE.BufferGeometry {
  const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0;
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, (uv.getX(idx) * dims[f][0]) / tile + b.x0 * 0.13, (uv.getY(idx) * dims[f][1]) / tile + b.y0 * 0.13);
    }
  }
  g.translate((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
  return g;
}

// ---------------------------------------------------------------- nav
export class Nav {
  cs = 1;
  w = 0;
  h = 0;
  ox = 0;
  oz = 0;
  blocked!: Uint8Array;
  near!: Uint8Array;
  g!: Float32Array;
  parent!: Int32Array;
  stamp!: Int32Array;
  closed!: Int32Array;
  cur = 0;
  heap: number[] = [];
  f!: Float32Array;

  build(bounds: Layout["bounds"], cols: Box[]) {
    this.ox = bounds.x0;
    this.oz = bounds.z0;
    this.w = Math.ceil((bounds.x1 - bounds.x0) / this.cs);
    this.h = Math.ceil((bounds.z1 - bounds.z0) / this.cs);
    const n = this.w * this.h;
    this.blocked = new Uint8Array(n);
    this.near = new Uint8Array(n);
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.stamp = new Int32Array(n);
    this.closed = new Int32Array(n);
    const rad = 0.5;
    const relevant = cols.filter((b) => b.y0 < 1.7 && b.y1 > 0.6);
    for (let j = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++) {
        const x = this.ox + (i + 0.5) * this.cs, z = this.oz + (j + 0.5) * this.cs;
        let bl = 0;
        for (const b of relevant) {
          if (x + rad > b.x0 && x - rad < b.x1 && z + rad > b.z0 && z - rad < b.z1) { bl = 1; break; }
        }
        this.blocked[j * this.w + i] = bl;
      }
    for (let j = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++) {
        let nr = 0;
        for (let dj = -1; dj <= 1 && !nr; dj++)
          for (let di = -1; di <= 1; di++) {
            const a = i + di, b = j + dj;
            if (a < 0 || b < 0 || a >= this.w || b >= this.h || this.blocked[b * this.w + a]) { nr = 1; break; }
          }
        this.near[j * this.w + i] = nr;
      }
  }
  cx(x: number) { return Math.floor((x - this.ox) / this.cs); }
  cz(z: number) { return Math.floor((z - this.oz) / this.cs); }
  idx(i: number, j: number) { return j * this.w + i; }
  wx(i: number) { return this.ox + (i + 0.5) * this.cs; }
  wz(j: number) { return this.oz + (j + 0.5) * this.cs; }
  walkable(x: number, z: number): boolean {
    const i = this.cx(x), j = this.cz(z);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return false;
    return !this.blocked[j * this.w + i];
  }
  nearest(x: number, z: number): [number, number] | null {
    const i0 = this.cx(x), j0 = this.cz(z);
    for (let r = 0; r < 10; r++) {
      let best: [number, number] | null = null, bd = 1e9;
      for (let j = j0 - r; j <= j0 + r; j++)
        for (let i = i0 - r; i <= i0 + r; i++) {
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
          if (i < 0 || j < 0 || i >= this.w || j >= this.h || this.blocked[j * this.w + i]) continue;
          const d = (i - i0) ** 2 + (j - j0) ** 2;
          if (d < bd) { bd = d; best = [i, j]; }
        }
      if (best) return best;
    }
    return null;
  }
  lineClear(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    const steps = Math.ceil(len / 0.4);
    for (let s = 0; s <= steps; s++) {
      const t = s / Math.max(1, steps);
      if (!this.walkable(ax + dx * t, az + dz * t)) return false;
      // widen check: perpendicular offsets
      const nx = -dz / (len || 1) * 0.3, nz = dx / (len || 1) * 0.3;
      if (!this.walkable(ax + dx * t + nx, az + dz * t + nz) || !this.walkable(ax + dx * t - nx, az + dz * t - nz)) return false;
    }
    return true;
  }
  private push(i: number) {
    const h = this.heap;
    h.push(i);
    let c = h.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (this.f[h[p]] <= this.f[h[c]]) break;
      [h[p], h[c]] = [h[c], h[p]];
      c = p;
    }
  }
  private pop(): number {
    const h = this.heap;
    const top = h[0];
    const last = h.pop()!;
    if (h.length) {
      h[0] = last;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1;
        let m = c;
        if (l < h.length && this.f[h[l]] < this.f[h[m]]) m = l;
        if (r < h.length && this.f[h[r]] < this.f[h[m]]) m = r;
        if (m === c) break;
        [h[m], h[c]] = [h[c], h[m]];
        c = m;
      }
    }
    return top;
  }
  findPath(fx: number, fz: number, tx: number, tz: number): THREE.Vector3[] | null {
    const s = this.nearest(fx, fz), e = this.nearest(tx, tz);
    if (!s || !e) return null;
    this.cur++;
    const cur = this.cur;
    const si = this.idx(s[0], s[1]), ei = this.idx(e[0], e[1]);
    this.heap.length = 0;
    this.g[si] = 0;
    this.stamp[si] = cur;
    this.parent[si] = -1;
    this.f[si] = 0;
    this.push(si);
    const W = this.w;
    let found = false;
    let iter = 0;
    while (this.heap.length && iter++ < 20000) {
      const c = this.pop();
      if (this.closed[c] === cur) continue;
      this.closed[c] = cur;
      if (c === ei) { found = true; break; }
      const ci = c % W, cj = (c / W) | 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = ci + di, nj = cj + dj;
          if (ni < 0 || nj < 0 || ni >= W || nj >= this.h) continue;
          const n = nj * W + ni;
          if (this.blocked[n] || this.closed[n] === cur) continue;
          if (di && dj && (this.blocked[cj * W + ni] || this.blocked[nj * W + ci])) continue;
          const cost = this.g[c] + (di && dj ? 1.414 : 1) + (this.near[n] ? 0.7 : 0);
          if (this.stamp[n] !== cur || cost < this.g[n]) {
            this.stamp[n] = cur;
            this.g[n] = cost;
            this.parent[n] = c;
            this.f[n] = cost + Math.hypot(ni - e[0], nj - e[1]);
            this.push(n);
          }
        }
    }
    if (!found) return null;
    const raw: THREE.Vector3[] = [];
    for (let c = ei; c !== -1; c = this.parent[c]) raw.push(new THREE.Vector3(this.wx(c % W), 0, this.wz((c / W) | 0)));
    raw.reverse();
    // smooth (string pulling)
    const out: THREE.Vector3[] = [];
    let a = 0;
    while (a < raw.length - 1) {
      let b = raw.length - 1;
      while (b > a + 1 && !this.lineClear(raw[a].x, raw[a].z, raw[b].x, raw[b].z)) b--;
      out.push(raw[b]);
      a = b;
    }
    return out;
  }
}

// ---------------------------------------------------------------- ray utils
export const rayN = new THREE.Vector3();
export function rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, b: Box, maxT: number): number {
  let tmin = 0, tmax = maxT;
  let nx = 0, ny = 0, nz = 0;
  // x
  if (Math.abs(dx) < 1e-9) { if (ox < b.x0 || ox > b.x1) return -1; }
  else {
    let t1 = (b.x0 - ox) / dx, t2 = (b.x1 - ox) / dx, sgn = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; sgn = 1; }
    if (t1 > tmin) { tmin = t1; nx = sgn; ny = 0; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dy) < 1e-9) { if (oy < b.y0 || oy > b.y1) return -1; }
  else {
    let t1 = (b.y0 - oy) / dy, t2 = (b.y1 - oy) / dy, sgn = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; sgn = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = sgn; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dz) < 1e-9) { if (oz < b.z0 || oz > b.z1) return -1; }
  else {
    let t1 = (b.z0 - oz) / dz, t2 = (b.z1 - oz) / dz, sgn = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; sgn = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = sgn; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  rayN.set(nx, ny, nz);
  return tmin;
}

export interface Body {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  r: number;
  h: number;
  onGround: boolean;
  landVel: number;
}

// ---------------------------------------------------------------- world
export class World {
  scene = new THREE.Scene();
  colliders: Box[] = [];
  solidDefs: BoxDef[] = [];
  dyn: DynBox[] = [];
  nav = new Nav();
  sun!: THREE.DirectionalLight;
  dynId = 1;
  env: THREE.Texture | null = null;

  constructor(public layout: Layout, renderer: THREE.WebGLRenderer) {
    const sc = this.scene;
    sc.background = new THREE.Color(0xd9855a);
    sc.fog = new THREE.FogExp2(0xd9855a, 0.0075);
    const pm = new THREE.PMREMGenerator(renderer);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    sc.environment = this.env;
    sc.environmentIntensity = 0.35;

    // sky dome
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(900, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { sunDir: { value: new THREE.Vector3(-0.55, 0.32, 0.6).normalize() } },
        vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
        fragmentShader: `varying vec3 vP; uniform vec3 sunDir;
          void main(){
            float h = vP.y;
            vec3 zen = vec3(0.07,0.08,0.28);
            vec3 mid = vec3(0.55,0.25,0.5);
            vec3 hor = vec3(1.0,0.58,0.33);
            vec3 c = mix(hor, mid, smoothstep(0.0,0.25,h));
            c = mix(c, zen, smoothstep(0.2,0.75,h));
            c = mix(c, vec3(0.45,0.2,0.18), smoothstep(0.0,-0.3,h));
            float s = max(dot(normalize(vP), normalize(sunDir)),0.0);
            c += vec3(1.0,0.7,0.4)*pow(s,6.0)*0.45 + vec3(1.0,0.9,0.7)*pow(s,300.0)*2.0;
            gl_FragColor = vec4(c,1.0);
          }`,
      }),
    );
    sky.renderOrder = -10;
    sc.add(sky);
    this.sky = sky;

    const hemi = new THREE.HemisphereLight(0x9a86d8, 0x5a4636, 1.15);
    sc.add(hemi);
    const sun = new THREE.DirectionalLight(0xffc690, 3.2);
    sun.position.set(-55, 60, 65);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sh = sun.shadow.camera;
    sh.left = -55; sh.right = 55; sh.top = 55; sh.bottom = -55; sh.near = 10; sh.far = 220;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    sc.add(sun);
    sc.add(sun.target);
    this.sun = sun;

    // build meshes
    const tx = makeTextures();
    const mats: Record<MatKey, THREE.Material> = {
      ground: new THREE.MeshStandardMaterial({ map: tx.ground, roughness: 0.9, metalness: 0.05 }),
      wall: new THREE.MeshStandardMaterial({ map: tx.concrete, roughness: 0.92, metalness: 0.0 }),
      wall2: new THREE.MeshStandardMaterial({ map: tx.panel, roughness: 0.6, metalness: 0.45 }),
      metal: new THREE.MeshStandardMaterial({ map: tx.metal, roughness: 0.5, metalness: 0.6 }),
      crate: new THREE.MeshStandardMaterial({ map: tx.crate, roughness: 0.85, metalness: 0.05 }),
      contR: new THREE.MeshStandardMaterial({ map: tx.contR, roughness: 0.6, metalness: 0.35 }),
      contB: new THREE.MeshStandardMaterial({ map: tx.contB, roughness: 0.6, metalness: 0.35 }),
      contY: new THREE.MeshStandardMaterial({ map: tx.contY, roughness: 0.6, metalness: 0.35 }),
      contG: new THREE.MeshStandardMaterial({ map: tx.contG, roughness: 0.6, metalness: 0.35 }),
      roof: new THREE.MeshStandardMaterial({ map: tx.metal, color: 0x7a7f8a, roughness: 0.6, metalness: 0.5 }),
      floorIn: new THREE.MeshStandardMaterial({ map: tx.floor, roughness: 0.7, metalness: 0.2 }),
      neonC: new THREE.MeshBasicMaterial({ color: 0x6fefff }),
      neonO: new THREE.MeshBasicMaterial({ color: 0xffa040 }),
      neonP: new THREE.MeshBasicMaterial({ color: 0xff5ad0 }),
      neonG: new THREE.MeshBasicMaterial({ color: 0x6aff9a }),
    };
    const groups = new Map<MatKey, THREE.BufferGeometry[]>();
    for (const b of layout.boxes) {
      const g = boxGeo(b, TILE[b.mat] ?? 4);
      if (!groups.has(b.mat)) groups.set(b.mat, []);
      groups.get(b.mat)!.push(g);
      if (b.solid) {
        this.colliders.push({ x0: b.x0, y0: b.y0, z0: b.z0, x1: b.x1, y1: b.y1, z1: b.z1 });
        this.solidDefs.push(b);
      }
    }
    for (const [k, list] of groups) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mats[k]);
      const neon = k.startsWith("neon");
      mesh.castShadow = !neon;
      mesh.receiveShadow = !neon;
      sc.add(mesh);
    }
    // ground
    const gg = new THREE.PlaneGeometry(900, 900);
    gg.rotateX(-Math.PI / 2);
    const uv = gg.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (900 / 8), uv.getY(i) * (900 / 8));
    const ground = new THREE.Mesh(gg, mats.ground);
    ground.receiveShadow = true;
    sc.add(ground);

    // skyline
    const skyMat = new THREE.MeshBasicMaterial({ map: tx.sky, color: 0x9a86b8 });
    tx.sky.repeat.set(2, 6);
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2 + Math.random() * 0.05;
      const r = 150 + Math.random() * 90;
      const w = 14 + Math.random() * 22, d = 14 + Math.random() * 22, h = 30 + Math.random() * 90;
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      geos.push(g);
    }
    sc.add(new THREE.Mesh(mergeGeometries(geos, false)!, skyMat));

    // lights
    for (const l of layout.lights) {
      const pl = new THREE.PointLight(l.color, l.intensity, l.dist, 1.6);
      pl.position.set(l.x, l.y, l.z);
      sc.add(pl);
    }
    // labels
    for (const lb of layout.labels) {
      const c = document.createElement("canvas");
      c.width = 256; c.height = 128;
      const g = c.getContext("2d")!;
      g.fillStyle = "rgba(10,14,22,0.0)"; g.fillRect(0, 0, 256, 128);
      g.font = "bold 84px 'Arial Black', Arial";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = lb.color; g.shadowBlur = 24;
      g.fillStyle = lb.color;
      g.fillText(lb.text, 128, 68);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
      m.position.set(lb.x, lb.y, lb.z);
      m.rotation.y = lb.x < 0 ? Math.PI / 2 : -Math.PI / 2;
      sc.add(m);
    }

    this.nav.build(layout.bounds, this.colliders);
  }

  sky!: THREE.Mesh;

  updateSun(p: THREE.Vector3) {
    const step = 110 / 2048;
    const sx = Math.round(p.x / step) * step, sz = Math.round(p.z / step) * step;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx - 55, 60, sz + 65);
    this.sun.target.updateMatrixWorld();
  }

  addDyn(b: Box, team: number, mesh?: THREE.Object3D): DynBox {
    const d: DynBox = { ...b, team, mesh, id: this.dynId++ };
    this.dyn.push(d);
    return d;
  }
  removeDyn(d: DynBox) {
    const i = this.dyn.indexOf(d);
    if (i >= 0) this.dyn.splice(i, 1);
  }

  /** nearest hit against geometry. `team` = shooter's team (dyn boxes of same team are transparent). -1 hits all. */
  rayWorld(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, team: number, out?: { nx: number; ny: number; nz: number }): number {
    let best = maxT;
    let hit = false;
    for (const b of this.colliders) {
      const t = rayBox(ox, oy, oz, dx, dy, dz, b, best);
      if (t >= 0 && t < best) {
        best = t; hit = true;
        if (out) { out.nx = rayN.x; out.ny = rayN.y; out.nz = rayN.z; }
      }
    }
    for (const b of this.dyn) {
      if (team >= 0 && b.team === team) continue;
      const t = rayBox(ox, oy, oz, dx, dy, dz, b, best);
      if (t >= 0 && t < best) {
        best = t; hit = true;
        if (out) { out.nx = rayN.x; out.ny = rayN.y; out.nz = rayN.z; }
      }
    }
    // ground
    if (dy < -1e-6) {
      const t = -oy / dy;
      if (t > 0 && t < best) {
        best = t; hit = true;
        if (out) { out.nx = 0; out.ny = 1; out.nz = 0; }
      }
    }
    return hit ? best : -1;
  }

  moveBody(b: Body, dt: number, stepH = 0.58) {
    const was = b.onGround;
    b.onGround = false;
    b.landVel = 0;
    b.pos.x += b.vel.x * dt;
    this.resolve(b, 0, was, stepH);
    b.pos.z += b.vel.z * dt;
    this.resolve(b, 2, was, stepH);
    b.pos.y += b.vel.y * dt;
    this.resolve(b, 1, was, stepH);
    if (b.pos.y <= 0) {
      if (b.vel.y < 0) { b.landVel = -b.vel.y; b.vel.y = 0; }
      b.pos.y = 0;
      b.onGround = true;
    }
  }

  private resolve(b: Body, axis: 0 | 1 | 2, was: boolean, stepH: number) {
    const r = b.r, p = b.pos;
    const test = (bx: Box) => {
      if (!(p.x - r < bx.x1 && p.x + r > bx.x0 && p.z - r < bx.z1 && p.z + r > bx.z0 && p.y < bx.y1 - 0.001 && p.y + b.h > bx.y0 + 0.001)) return;
      if (axis === 1) {
        if (b.vel.y <= 0) { if (b.vel.y < 0) b.landVel = Math.max(b.landVel, -b.vel.y); p.y = bx.y1; b.vel.y = 0; b.onGround = true; }
        else { p.y = bx.y0 - b.h - 0.001; b.vel.y = 0; }
        return;
      }
      const rise = bx.y1 - p.y;
      if (was && rise > 0 && rise <= stepH && b.vel.y <= 0.5) { p.y = bx.y1; b.onGround = true; return; }
      if (axis === 0) {
        if (b.vel.x > 0) p.x = bx.x0 - r - 0.001;
        else if (b.vel.x < 0) p.x = bx.x1 + r + 0.001;
        else p.x = p.x < (bx.x0 + bx.x1) / 2 ? bx.x0 - r - 0.001 : bx.x1 + r + 0.001;
        b.vel.x = 0;
      } else {
        if (b.vel.z > 0) p.z = bx.z0 - r - 0.001;
        else if (b.vel.z < 0) p.z = bx.z1 + r + 0.001;
        else p.z = p.z < (bx.z0 + bx.z1) / 2 ? bx.z0 - r - 0.001 : bx.z1 + r + 0.001;
        b.vel.z = 0;
      }
    };
    for (const bx of this.colliders) test(bx);
    for (const bx of this.dyn) test(bx);
    // keep within bounds
    const bd = this.layout.bounds;
    p.x = Math.min(bd.x1 - r, Math.max(bd.x0 + r, p.x));
    p.z = Math.min(bd.z1 - r, Math.max(bd.z0 + r, p.z));
  }

  overlaps(p: THREE.Vector3, r: number, h: number): boolean {
    for (const bx of this.colliders)
      if (p.x - r < bx.x1 && p.x + r > bx.x0 && p.z - r < bx.z1 && p.z + r > bx.z0 && p.y < bx.y1 - 0.001 && p.y + h > bx.y0 + 0.001) return true;
    return false;
  }
}
