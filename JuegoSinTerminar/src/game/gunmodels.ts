import * as THREE from "three";
import type { WeaponDef } from "./weapons";

export interface GunModel {
  root: THREE.Group;
  mag: THREE.Group | null;
  slide: THREE.Group | null;
  pump: THREE.Group | null;
  bolt: THREE.Group | null;
  hammer: THREE.Mesh | null;
  cylinder: THREE.Group | null;
  muzzle: THREE.Vector3;
  eject: THREE.Vector3;
  ads: THREE.Vector3;
  grip: THREE.Vector3;
  fore: THREE.Vector3;
  magwell: THREE.Vector3;
  boltPos: THREE.Vector3;
  loadPort: THREE.Vector3;
  len: number;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function stdMat(color: number, metal = 0.6, rough = 0.45, emissive = 0, ei = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${metal}|${rough}|${emissive}|${ei}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive, emissiveIntensity: ei });
    matCache.set(key, m);
  }
  return m;
}

function bx(parent: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.rotation.x = rx;
  mesh.castShadow = false;
  parent.add(mesh);
  return mesh;
}

function cy(parent: THREE.Object3D, r: number, len: number, m: THREE.Material, x = 0, y = 0, z = 0, axis: "z" | "y" | "x" = "z", seg = 14): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
  mesh.position.set(x, y, z);
  if (axis === "z") mesh.rotation.x = Math.PI / 2;
  if (axis === "x") mesh.rotation.z = Math.PI / 2;
  parent.add(mesh);
  return mesh;
}

export function buildGun(def: WeaponDef): GunModel {
  const s = def.spec;
  const root = new THREE.Group();
  const body = stdMat(s.body, 0.7, 0.38);
  const dark = stdMat(0x14171d, 0.85, 0.35);
  const mid = stdMat(0x2b2f38, 0.75, 0.4);
  const polymer = stdMat(0x1b1d22, 0.1, 0.8);
  const accent = stdMat(s.accent, 0.3, 0.4, s.accent, 1.1);
  const brass = stdMat(0xd9a441, 0.9, 0.3);
  const by = s.h * 0.12; // barrel axis height
  const isPistol = s.grip === "pistol";
  const isRevolver = s.action === "hammer";

  let slide: THREE.Group | null = null;
  let pump: THREE.Group | null = null;
  let bolt: THREE.Group | null = null;
  let hammer: THREE.Mesh | null = null;
  let cylinder: THREE.Group | null = null;

  const front = -s.len / 2;
  const rear = s.len / 2;

  // ---------- receiver ----------
  if (isPistol && !isRevolver) {
    bx(root, s.w * 0.9, s.h * 0.5, s.len * 0.95, polymer, 0, -s.h * 0.25, 0);
    slide = new THREE.Group();
    bx(slide, s.w, s.h * 0.55, s.len, body, 0, s.h * 0.2, 0);
    for (let i = 0; i < 5; i++) bx(slide, s.w + 0.002, s.h * 0.45, 0.004, dark, 0, s.h * 0.2, rear - 0.02 - i * 0.008);
    bx(slide, s.w * 0.3, 0.004, s.len * 0.8, accent, 0, s.h * 0.2 + s.h * 0.28, 0);
    root.add(slide);
  } else if (isRevolver) {
    bx(root, s.w, s.h * 0.9, s.len, body, 0, 0, 0);
    bx(root, s.w * 0.6, 0.012, s.len * 0.9, dark, 0, s.h * 0.45, 0);
    bx(root, 0.003, s.h * 0.5, s.len * 0.5, accent, s.w / 2 + 0.001, 0, 0.0);
    hammer = bx(root, 0.012, 0.03, 0.02, dark, 0, s.h * 0.45 + 0.012, rear - 0.005, -0.5);
    // cylinder
    cylinder = new THREE.Group();
    cy(cylinder, 0.034, 0.055, mid, 0, 0, 0, "z", 18);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      cy(cylinder, 0.007, 0.056, dark, Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0, "z", 8);
    }
    cylinder.position.set(0, by * 0.5, front + 0.0);
    root.add(cylinder);
  } else {
    bx(root, s.w, s.h, s.len, body, 0, 0, 0);
    bx(root, s.w * 0.55, 0.012, s.len * 0.92, dark, 0, s.h / 2 + 0.006, 0); // top rail
    for (let i = 0; i < 9; i++) bx(root, s.w * 0.55, 0.006, 0.006, mid, 0, s.h / 2 + 0.013, front + 0.03 + i * (s.len * 0.9 / 9));
    bx(root, 0.003, s.h * 0.5, s.len * 0.4, accent, s.w / 2 + 0.0015, 0, -s.len * 0.05);
    bx(root, 0.003, s.h * 0.5, s.len * 0.4, accent, -s.w / 2 - 0.0015, 0, -s.len * 0.05);
    bx(root, s.w * 1.04, s.h * 0.35, s.len * 0.22, mid, 0, -s.h * 0.05, rear - s.len * 0.2);
    // ejection port
    bx(root, 0.004, s.h * 0.28, s.len * 0.2, dark, s.w / 2 + 0.001, s.h * 0.2, -s.len * 0.02);
    if (s.action === "charge") {
      bolt = new THREE.Group();
      bx(bolt, 0.016, 0.014, 0.05, dark, s.w / 2 + 0.008, s.h * 0.32, 0);
      bx(bolt, 0.012, 0.012, 0.012, accent, s.w / 2 + 0.018, s.h * 0.32, 0.018);
      bolt.position.z = rear - s.len * 0.3;
      root.add(bolt);
    } else if (s.action === "bolt") {
      bolt = new THREE.Group();
      bx(bolt, s.w * 0.9, s.h * 0.3, s.len * 0.32, mid, 0, s.h * 0.3, 0);
      cy(bolt, 0.005, 0.07, dark, s.w / 2 + 0.035, s.h * 0.3, 0.02, "x", 8);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), accent);
      knob.position.set(s.w / 2 + 0.07, s.h * 0.3, 0.02);
      bolt.add(knob);
      bolt.position.z = rear - s.len * 0.3;
      root.add(bolt);
    } else if (s.action === "pump") {
      bx(root, s.w * 0.95, s.h * 0.3, s.len * 0.2, mid, 0, s.h * 0.3, 0.02);
    }
  }

  // ---------- handguard ----------
  if (s.hg > 0) {
    const hgGroup = new THREE.Group();
    bx(hgGroup, s.w * 1.02, s.hgH, s.hg, s.action === "pump" ? stdMat(0x4a3a30, 0.2, 0.7) : mid, 0, by - 0.006, 0);
    bx(hgGroup, s.w * 0.4, 0.004, s.hg * 0.9, accent, 0, by - 0.006 + s.hgH / 2 + 0.002, 0);
    for (let i = 0; i < 4; i++) bx(hgGroup, s.w * 1.06, s.hgH * 0.8, 0.005, dark, 0, by - 0.006, -s.hg * 0.35 + i * s.hg * 0.2);
    hgGroup.position.z = front - s.hg / 2;
    root.add(hgGroup);
    if (s.action === "pump") pump = hgGroup;
  }

  // ---------- barrel ----------
  const barrelStart = front - s.hg;
  const bl = s.barrel + (s.hg > 0 ? 0.02 : s.len * 0.0);
  cy(root, s.barrelR, bl, dark, 0, by, barrelStart - bl / 2 + 0.01);
  if (isRevolver) {
    bx(root, 0.012, 0.012, bl * 0.9, mid, 0, by + s.barrelR + 0.004, barrelStart - bl * 0.45);
    bx(root, 0.014, 0.024, 0.014, dark, 0, by - 0.02, barrelStart + 0.01);
  }
  let tip = barrelStart - bl + 0.01;
  const mx = s.muzzle;
  if (mx === "brake") {
    cy(root, s.barrelR * 1.55, 0.04, mid, 0, by, tip - 0.018);
    bx(root, s.barrelR * 3.4, 0.004, 0.006, dark, 0, by, tip - 0.012);
    bx(root, s.barrelR * 3.4, 0.004, 0.006, dark, 0, by, tip - 0.026);
    tip -= 0.038;
  } else if (mx === "suppressor") {
    cy(root, s.barrelR * 2.5, 0.15, stdMat(0x181a20, 0.6, 0.5), 0, by, tip - 0.06);
    cy(root, s.barrelR * 2.55, 0.01, accent, 0, by, tip - 0.01);
    tip -= 0.135;
  } else if (mx === "choke") {
    cy(root, s.barrelR * 1.2, 0.026, mid, 0, by, tip - 0.01);
    tip -= 0.022;
  } else if (mx === "comp") {
    cy(root, s.barrelR * 1.5, 0.045, mid, 0, by, tip - 0.02);
    bx(root, s.barrelR * 3.2, 0.006, 0.01, dark, 0, by + s.barrelR * 1.6, tip - 0.02);
    tip -= 0.042;
  }

  // ---------- stock ----------
  if (s.stock > 0) {
    bx(root, s.w * 0.85, s.h * 1.05, s.stock, polymer, 0, -s.h * 0.18, rear + s.stock / 2 - 0.01);
    bx(root, s.w * 0.9, s.h * 1.2, 0.018, stdMat(0x0d0e10, 0.0, 0.9), 0, -s.h * 0.18, rear + s.stock - 0.005);
    bx(root, s.w * 0.4, 0.006, s.stock * 0.7, accent, 0, -s.h * 0.18 + s.h * 0.53, rear + s.stock * 0.45);
  }

  // ---------- grip / trigger ----------
  let gripPos: THREE.Vector3;
  if (isPistol) {
    const gz = rear - 0.03;
    bx(root, s.w * 0.95, 0.1, 0.048, polymer, 0, -s.h * 0.5 - 0.035, gz, -0.2);
    bx(root, s.w * 0.4, 0.07, 0.003, accent, s.w * 0.48, -s.h * 0.5 - 0.03, gz, -0.2);
    gripPos = new THREE.Vector3(0, -s.h * 0.5 - 0.04, gz);
  } else {
    const gz = rear - s.len * 0.2;
    bx(root, s.w * 0.85, 0.1, 0.045, polymer, 0, -s.h / 2 - 0.045, gz, -0.35);
    gripPos = new THREE.Vector3(0, -s.h / 2 - 0.05, gz + 0.015);
  }
  // trigger guard
  {
    const tz = gripPos.z - 0.045;
    const ty = -(s.h * (isPistol ? 0.5 : 0.5)) - 0.012;
    bx(root, 0.008, 0.006, 0.07, dark, 0, ty - 0.018, tz - 0.03);
    bx(root, 0.008, 0.022, 0.006, dark, 0, ty - 0.007, tz - 0.066);
    bx(root, 0.006, 0.018, 0.005, accent, 0, ty - 0.004, tz - 0.012, 0.2);
  }

  // ---------- magazine ----------
  const magGroup = new THREE.Group();
  let hasMag = true;
  switch (s.mag) {
    case "box":
      bx(magGroup, s.w * 0.7, s.magLen, 0.04, stdMat(0x15171b, 0.4, 0.5), 0, -s.magLen / 2, 0);
      bx(magGroup, s.w * 0.72, 0.012, 0.044, accent, 0, -s.magLen + 0.006, 0);
      bx(magGroup, s.w * 0.55, 0.012, 0.03, brass, 0, 0.004, 0);
      break;
    case "curved": {
      const a = new THREE.Group();
      bx(a, s.w * 0.7, s.magLen * 0.55, 0.04, stdMat(0x15171b, 0.4, 0.5), 0, -s.magLen * 0.275, 0);
      const b = new THREE.Group();
      bx(b, s.w * 0.7, s.magLen * 0.55, 0.04, stdMat(0x15171b, 0.4, 0.5), 0, -s.magLen * 0.275, 0);
      bx(b, s.w * 0.72, 0.012, 0.044, accent, 0, -s.magLen * 0.55 + 0.006, 0);
      b.position.y = -s.magLen * 0.52;
      b.rotation.x = 0.22;
      a.rotation.x = 0.1;
      magGroup.add(a);
      a.add(b);
      b.position.set(0, -s.magLen * 0.55, 0);
      bx(magGroup, s.w * 0.55, 0.012, 0.03, brass, 0, 0.004, 0);
      break;
    }
    case "drum":
      cy(magGroup, 0.075, 0.065, stdMat(0x1c1d21, 0.5, 0.5), 0, -0.07, 0, "x", 24);
      cy(magGroup, 0.05, 0.068, accent, 0, -0.07, 0, "x", 20);
      cy(magGroup, 0.03, 0.07, dark, 0, -0.07, 0, "x", 12);
      bx(magGroup, 0.03, 0.04, 0.04, dark, 0, -0.01, 0);
      break;
    case "pistol":
      bx(magGroup, s.w * 0.7, 0.11, 0.036, stdMat(0x15171b, 0.4, 0.5), 0, -0.05, 0);
      bx(magGroup, s.w * 0.98, 0.014, 0.05, accent, 0, -0.11, 0);
      magGroup.rotation.x = -0.2;
      break;
    case "tube":
      hasMag = false;
      cy(root, 0.012, s.magLen, mid, 0, by - s.barrelR - 0.018, front - s.magLen / 2 + 0.03);
      cy(root, 0.0135, 0.02, accent, 0, by - s.barrelR - 0.018, front - s.magLen + 0.03);
      break;
    default:
      hasMag = false;
  }
  let mag: THREE.Group | null = null;
  if (hasMag && s.mag !== "cylinder" && s.mag !== "none") {
    mag = magGroup;
    if (s.mag === "pistol") {
      mag.position.set(0, -s.h * 0.5, gripPos.z + 0.012);
    } else {
      mag.position.set(0, -s.h / 2 + 0.005, s.magZ);
    }
    root.add(mag);
  }

  // ---------- sights ----------
  let adsY = s.h / 2 + 0.02;
  let adsZ = rear - 0.03;
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x4a6fff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, emissive: 0x1a2a66, emissiveIntensity: 0.4 });
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  if (s.sight === "iron") {
    const topY = s.h / 2 + 0.024;
    const baseY = isPistol ? (slide ? s.h * 0.2 + s.h * 0.275 : s.h * 0.45) : s.h / 2;
    const ty = isPistol ? baseY + 0.012 : topY;
    // rear sight
    bx(root, 0.006, 0.014, 0.012, dark, -0.012, ty - 0.007 - (isPistol ? 0 : 0), rear - 0.03);
    bx(root, 0.006, 0.014, 0.012, dark, 0.012, ty - 0.007, rear - 0.03);
    // front post
    const fz = isPistol ? front + 0.012 : barrelStart - 0.005;
    const postH = Math.max(0.01, ty - by + 0.0);
    bx(root, 0.004, postH, 0.006, dark, 0, by + postH / 2, fz);
    bx(root, 0.002, 0.004, 0.002, accent, 0, ty + 0.003, fz);
    adsY = ty + 0.001;
    adsZ = rear - 0.03;
  } else if (s.sight === "reddot") {
    const z = -s.len * 0.08;
    const base = s.h / 2 + 0.013;
    bx(root, 0.034, 0.01, 0.06, dark, 0, base + 0.005, z);
    bx(root, 0.004, 0.036, 0.05, dark, 0.0165, base + 0.025, z);
    bx(root, 0.004, 0.036, 0.05, dark, -0.0165, base + 0.025, z);
    bx(root, 0.034, 0.004, 0.05, dark, 0, base + 0.045, z);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.029, 0.03), lensMat);
    lens.position.set(0, base + 0.028, z + 0.024);
    root.add(lens);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 10), dotMat);
    dot.position.set(0, base + 0.028, z + 0.0235);
    root.add(dot);
    adsY = base + 0.028;
    adsZ = z + 0.02;
  } else if (s.sight === "holo") {
    const z = -s.len * 0.05;
    const base = s.h / 2 + 0.013;
    bx(root, 0.04, 0.012, 0.075, dark, 0, base + 0.006, z);
    bx(root, 0.005, 0.045, 0.07, dark, 0.0215, base + 0.034, z);
    bx(root, 0.005, 0.045, 0.07, dark, -0.0215, base + 0.034, z);
    bx(root, 0.044, 0.006, 0.07, dark, 0, base + 0.06, z);
    bx(root, 0.03, 0.003, 0.07, accent, 0, base + 0.0632, z);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.037, 0.042), lensMat);
    lens.position.set(0, base + 0.036, z + 0.03);
    root.add(lens);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.0035, 0.0045, 20), new THREE.MeshBasicMaterial({ color: s.accent, side: THREE.DoubleSide }));
    ring.position.set(0, base + 0.036, z + 0.0295);
    root.add(ring);
    adsY = base + 0.036;
    adsZ = z + 0.03;
  } else {
    // scope
    const low = s.sight === "scopeLow";
    const r = low ? 0.02 : 0.026;
    const L = low ? 0.17 : 0.24;
    const base = s.h / 2 + 0.013;
    const y = base + r + 0.016;
    const z = -s.len * 0.05;
    cy(root, r, L, stdMat(0x101216, 0.7, 0.35), 0, y, z, "z", 20);
    cy(root, r * 1.35, L * 0.22, stdMat(0x0c0d10, 0.7, 0.35), 0, y, z - L * 0.46, "z", 20);
    cy(root, r * 1.2, L * 0.16, stdMat(0x0c0d10, 0.7, 0.35), 0, y, z + L * 0.5, "z", 20);
    cy(root, r * 1.22, 0.01, accent, 0, y, z + L * 0.31, "z", 20);
    bx(root, 0.012, 0.02, 0.012, dark, 0, base + 0.012, z - L * 0.25);
    bx(root, 0.012, 0.02, 0.012, dark, 0, base + 0.012, z + L * 0.25);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(r * 1.1, 20), new THREE.MeshStandardMaterial({ color: 0x223a66, roughness: 0.05, metalness: 0.5, emissive: 0x112244, emissiveIntensity: 0.5 }));
    lens.position.set(0, y, z - L * 0.57);
    lens.rotation.y = Math.PI;
    root.add(lens);
    adsY = y;
    adsZ = z + L * 0.55;
  }

  const muzzle = new THREE.Vector3(0, by, tip - 0.01);
  const eject = new THREE.Vector3(s.w / 2 + 0.006, s.h * 0.2, isPistol ? 0 : -s.len * 0.02);
  const ads = new THREE.Vector3(0, adsY, adsZ);
  let fore: THREE.Vector3;
  if (s.hg > 0) fore = new THREE.Vector3(0, by - s.hgH / 2 - 0.004, front - s.hg * 0.5);
  else if (isRevolver) fore = new THREE.Vector3(-0.026, gripPos.y - 0.005, gripPos.z - 0.012);
  else if (isPistol) fore = new THREE.Vector3(-0.03, gripPos.y - 0.004, gripPos.z - 0.012);
  else fore = new THREE.Vector3(0, -s.h / 2 - 0.02, front - 0.03);
  const magwell = new THREE.Vector3(0, -s.h / 2, isPistol ? gripPos.z : s.magZ);
  const boltPos = new THREE.Vector3(s.w / 2 + 0.012, s.h * 0.32, rear - s.len * 0.3);
  const loadPort = new THREE.Vector3(0, -s.h / 2 - 0.01, isRevolver ? front : s.len * 0.0);

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      (o as THREE.Mesh).castShadow = false;
    }
  });

  return { root, mag, slide, pump, bolt, hammer, cylinder, muzzle, eject, ads, grip: gripPos, fore, magwell, boltPos, loadPort, len: s.len + s.hg + s.barrel };
}
