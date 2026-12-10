export interface GunSpec {
  len: number;
  h: number;
  w: number;
  barrel: number;
  barrelR: number;
  hg: number;
  hgH: number;
  stock: number;
  grip: "rifle" | "pistol" | "smg" | "none";
  mag: "box" | "curved" | "drum" | "tube" | "none" | "pistol" | "cylinder";
  magZ: number;
  magLen: number;
  sight: "iron" | "reddot" | "holo" | "scope" | "scopeLow";
  muzzle: "none" | "brake" | "suppressor" | "choke" | "comp";
  action: "slide" | "bolt" | "pump" | "charge" | "hammer";
  body: number;
  accent: number;
}

export interface WeaponDef {
  id: string;
  name: string;
  cls: string;
  desc: string;
  dmg: number;
  pellets: number;
  rpm: number;
  mag: number;
  reload: number;
  mode: "auto" | "semi" | "burst" | "pump" | "bolt";
  burst: number;
  burstGap: number;
  hip: number;
  ads: number;
  recV: number;
  recH: number;
  pattern: number[];
  range0: number;
  range1: number;
  minMul: number;
  headMul: number;
  zoom: number;
  adsTime: number;
  moveMul: number;
  swap: number;
  reloadType: "mag" | "shell";
  shellTime: number;
  kickBack: number;
  kickRot: number;
  sound: "ar" | "smg" | "shotgun" | "sniper" | "lmg" | "pistol" | "revolver" | "dmr" | "burst" | "pdw";
  tracer: number;
  scope: boolean;
  stats: { dmg: number; rate: number; range: number; control: number };
  spec: GunSpec;
}

const base = {
  pellets: 1,
  burst: 1,
  burstGap: 0,
  headMul: 1.8,
  swap: 0.38,
  reloadType: "mag" as const,
  shellTime: 0,
  scope: false,
  minMul: 0.7,
};

export const WEAPONS: WeaponDef[] = [
  {
    ...base,
    id: "falcon",
    name: "FALCON AR",
    cls: "Fusil de asalto",
    desc: "Equilibrado y confiable. Tu arma para cualquier situación.",
    dmg: 17, rpm: 650, mag: 30, reload: 2.3, mode: "auto",
    hip: 2.6, ads: 0.3, recV: 0.55, recH: 0.3,
    pattern: [0, 0.2, -0.3, 0.5, 0.9, 0.4, -0.5, -0.9, -0.4, 0.2, 0.7, 1, 0.3, -0.6, -1],
    range0: 28, range1: 75, zoom: 1.4, adsTime: 0.2, moveMul: 0.97, kickBack: 0.03, kickRot: 0.035,
    sound: "ar", tracer: 0xffd27a,
    stats: { dmg: 55, rate: 62, range: 65, control: 70 },
    spec: { len: 0.34, h: 0.085, w: 0.055, barrel: 0.2, barrelR: 0.011, hg: 0.26, hgH: 0.075, stock: 0.22, grip: "rifle", mag: "curved", magZ: -0.02, magLen: 0.15, sight: "reddot", muzzle: "comp", action: "charge", body: 0x2b303b, accent: 0xff8a1f },
  },
  {
    ...base,
    id: "triad",
    name: "TRIAD",
    cls: "Fusil de ráfagas",
    desc: "Ráfagas de 3 balas precisas. Gran daño por ráfaga a media distancia.",
    dmg: 21, rpm: 800, mag: 27, reload: 2.2, mode: "burst", burst: 3, burstGap: 0.2,
    hip: 2.2, ads: 0.2, recV: 0.7, recH: 0.2,
    pattern: [0, 0.3, -0.3],
    range0: 35, range1: 85, zoom: 1.5, adsTime: 0.2, moveMul: 0.97, kickBack: 0.032, kickRot: 0.04,
    sound: "burst", tracer: 0x8fe9ff, headMul: 1.9,
    stats: { dmg: 62, rate: 55, range: 72, control: 85 },
    spec: { len: 0.32, h: 0.088, w: 0.055, barrel: 0.18, barrelR: 0.011, hg: 0.2, hgH: 0.07, stock: 0.2, grip: "rifle", mag: "box", magZ: 0.0, magLen: 0.12, sight: "holo", muzzle: "brake", action: "charge", body: 0x1f2630, accent: 0x35e6ff },
  },
  {
    ...base,
    id: "hornet",
    name: "HORNET SMG",
    cls: "Subfusil",
    desc: "Cadencia altísima y movilidad. Domina el combate cercano.",
    dmg: 11, rpm: 900, mag: 32, reload: 1.8, mode: "auto",
    hip: 2.2, ads: 0.55, recV: 0.4, recH: 0.38,
    pattern: [0, 0.5, 1, 0.4, -0.3, -0.9, -0.5, 0.2, 0.8, 0.3, -0.6, -1],
    range0: 16, range1: 48, minMul: 0.55, zoom: 1.25, adsTime: 0.15, moveMul: 1.02, swap: 0.3, kickBack: 0.022, kickRot: 0.03,
    sound: "smg", tracer: 0xffe38a,
    stats: { dmg: 40, rate: 82, range: 38, control: 60 },
    spec: { len: 0.27, h: 0.09, w: 0.055, barrel: 0.1, barrelR: 0.012, hg: 0.12, hgH: 0.08, stock: 0.12, grip: "smg", mag: "box", magZ: 0.0, magLen: 0.17, sight: "reddot", muzzle: "suppressor", action: "charge", body: 0x303644, accent: 0xffd23a },
  },
  {
    ...base,
    id: "wasp",
    name: "WASP PDW",
    cls: "Pistola ametralladora",
    desc: "Cadencia absurda. Derrite a corta distancia pero patalea como una mula.",
    dmg: 8, rpm: 1150, mag: 40, reload: 1.7, mode: "auto",
    hip: 3.2, ads: 1.0, recV: 0.3, recH: 0.55,
    pattern: [0, -0.8, 0.8, -0.4, 1, -1, 0.5, -0.6],
    range0: 12, range1: 36, minMul: 0.5, zoom: 1.2, adsTime: 0.12, moveMul: 1.04, swap: 0.25, kickBack: 0.02, kickRot: 0.028,
    sound: "pdw", tracer: 0xff9de0,
    stats: { dmg: 32, rate: 98, range: 28, control: 42 },
    spec: { len: 0.2, h: 0.085, w: 0.05, barrel: 0.07, barrelR: 0.011, hg: 0.05, hgH: 0.07, stock: 0, grip: "smg", mag: "box", magZ: 0.02, magLen: 0.21, sight: "reddot", muzzle: "comp", action: "slide", body: 0x1c1c26, accent: 0xff4fb8 },
  },
  {
    ...base,
    id: "hammer",
    name: "HAMMER-12",
    cls: "Escopeta de bombeo",
    desc: "Un disparo, un problema menos. Letal a quemarropa, lenta al bombear.",
    dmg: 11.5, pellets: 8, rpm: 75, mag: 6, reload: 0, mode: "pump",
    hip: 4.8, ads: 3.4, recV: 4.2, recH: 0.8, pattern: [0.4, -0.4],
    range0: 7, range1: 24, minMul: 0.22, zoom: 1.2, adsTime: 0.2, moveMul: 0.98, swap: 0.4, kickBack: 0.075, kickRot: 0.1, headMul: 1.5,
    reloadType: "shell", shellTime: 0.5,
    sound: "shotgun", tracer: 0xffc27a,
    stats: { dmg: 95, rate: 22, range: 18, control: 40 },
    spec: { len: 0.3, h: 0.075, w: 0.055, barrel: 0.3, barrelR: 0.015, hg: 0.28, hgH: 0.07, stock: 0.26, grip: "rifle", mag: "tube", magZ: 0, magLen: 0.3, sight: "iron", muzzle: "choke", action: "pump", body: 0x3a2b24, accent: 0xff6a3a },
  },
  {
    ...base,
    id: "breaker",
    name: "BREAKER",
    cls: "Escopeta semiautomática",
    desc: "Disparos rápidos de dispersión media. Perfecta para presionar sin pausa.",
    dmg: 8.5, pellets: 7, rpm: 220, mag: 8, reload: 0, mode: "semi",
    hip: 4.2, ads: 2.9, recV: 2.4, recH: 0.6, pattern: [0.3, -0.5, 0.2],
    range0: 8, range1: 22, minMul: 0.2, zoom: 1.2, adsTime: 0.2, moveMul: 0.98, swap: 0.4, kickBack: 0.06, kickRot: 0.08, headMul: 1.5,
    reloadType: "shell", shellTime: 0.38,
    sound: "shotgun", tracer: 0xffc27a,
    stats: { dmg: 58, rate: 48, range: 20, control: 55 },
    spec: { len: 0.32, h: 0.085, w: 0.06, barrel: 0.2, barrelR: 0.015, hg: 0.2, hgH: 0.08, stock: 0.22, grip: "rifle", mag: "tube", magZ: 0, magLen: 0.26, sight: "holo", muzzle: "brake", action: "charge", body: 0x252b33, accent: 0xff3a3a },
  },
  {
    ...base,
    id: "longbow",
    name: "LONGBOW DMR",
    cls: "Fusil de precisión",
    desc: "Semiautomático de largo alcance. Cada bala cuenta, premia la puntería.",
    dmg: 52, rpm: 230, mag: 10, reload: 2.6, mode: "semi",
    hip: 1.6, ads: 0.04, recV: 1.5, recH: 0.3, pattern: [0.3, -0.3, 0.5, -0.5],
    range0: 55, range1: 120, minMul: 0.8, zoom: 2.8, adsTime: 0.26, moveMul: 0.94, swap: 0.45, kickBack: 0.04, kickRot: 0.06, headMul: 2.0,
    sound: "dmr", tracer: 0x9fe8ff,
    stats: { dmg: 88, rate: 30, range: 94, control: 60 },
    spec: { len: 0.36, h: 0.08, w: 0.05, barrel: 0.32, barrelR: 0.012, hg: 0.3, hgH: 0.065, stock: 0.26, grip: "rifle", mag: "box", magZ: 0.0, magLen: 0.11, sight: "scopeLow", muzzle: "comp", action: "charge", body: 0x2a3b30, accent: 0xb6ff3a },
  },
  {
    ...base,
    id: "halcyon",
    name: "HALCYON",
    cls: "Francotirador",
    desc: "Cerrojo de un tiro. A la cabeza son 262 de daño: eliminación instantánea.",
    dmg: 105, rpm: 52, mag: 5, reload: 3.2, mode: "bolt",
    hip: 7, ads: 0, recV: 3.2, recH: 0.4, pattern: [0.2],
    range0: 80, range1: 200, minMul: 0.95, zoom: 5.5, adsTime: 0.32, moveMul: 0.9, swap: 0.55, kickBack: 0.07, kickRot: 0.11, headMul: 2.5, scope: true,
    sound: "sniper", tracer: 0xc9f0ff,
    stats: { dmg: 100, rate: 8, range: 100, control: 50 },
    spec: { len: 0.4, h: 0.075, w: 0.05, barrel: 0.4, barrelR: 0.013, hg: 0.28, hgH: 0.06, stock: 0.3, grip: "rifle", mag: "box", magZ: 0.02, magLen: 0.07, sight: "scope", muzzle: "brake", action: "bolt", body: 0x1b2230, accent: 0x7fd0ff },
  },
  {
    ...base,
    id: "tempest",
    name: "TEMPEST LMG",
    cls: "Ametralladora ligera",
    desc: "60 balas de lluvia constante. Lenta, pesada y arrolladora si controlas el retroceso.",
    dmg: 15, rpm: 700, mag: 60, reload: 4.2, mode: "auto",
    hip: 3.2, ads: 0.6, recV: 0.38, recH: 0.5,
    pattern: [0, 0.3, 0.7, 1, 0.7, 0.2, -0.4, -0.9, -1, -0.5, 0, 0.5],
    range0: 30, range1: 80, zoom: 1.45, adsTime: 0.32, moveMul: 0.88, swap: 0.55, kickBack: 0.028, kickRot: 0.032,
    sound: "lmg", tracer: 0xffb35a,
    stats: { dmg: 52, rate: 66, range: 70, control: 55 },
    spec: { len: 0.4, h: 0.1, w: 0.065, barrel: 0.22, barrelR: 0.014, hg: 0.26, hgH: 0.085, stock: 0.24, grip: "rifle", mag: "drum", magZ: 0.0, magLen: 0.14, sight: "reddot", muzzle: "brake", action: "charge", body: 0x34312b, accent: 0xffa21f },
  },
  {
    ...base,
    id: "sidewinder",
    name: "SIDEWINDER",
    cls: "Pistola",
    desc: "Cambio de arma instantáneo y gatillo ágil. Tu mejor respaldo.",
    dmg: 22, rpm: 480, mag: 14, reload: 1.5, mode: "semi",
    hip: 1.8, ads: 0.25, recV: 1.0, recH: 0.3, pattern: [0.2, -0.3, 0.1],
    range0: 20, range1: 50, minMul: 0.55, zoom: 1.2, adsTime: 0.12, moveMul: 1.05, swap: 0.22, kickBack: 0.035, kickRot: 0.07, headMul: 2.0,
    sound: "pistol", tracer: 0xffe9a0,
    stats: { dmg: 38, rate: 42, range: 40, control: 78 },
    spec: { len: 0.18, h: 0.05, w: 0.032, barrel: 0.04, barrelR: 0.01, hg: 0, hgH: 0.04, stock: 0, grip: "pistol", mag: "pistol", magZ: 0.05, magLen: 0.1, sight: "iron", muzzle: "none", action: "slide", body: 0x252a33, accent: 0xff8a1f },
  },
  {
    ...base,
    id: "marshal",
    name: "MARSHAL",
    cls: "Revólver pesado",
    desc: "6 balas, 64 de daño cada una. Tres tiros al cuerpo y se acabó.",
    dmg: 64, rpm: 135, mag: 6, reload: 0, mode: "semi",
    hip: 1.2, ads: 0.05, recV: 3.4, recH: 0.5, pattern: [0.3, -0.3],
    range0: 32, range1: 75, minMul: 0.65, zoom: 1.3, adsTime: 0.14, moveMul: 1.0, swap: 0.3, kickBack: 0.06, kickRot: 0.14, headMul: 2.0,
    reloadType: "shell", shellTime: 0.24,
    sound: "revolver", tracer: 0xffd890,
    stats: { dmg: 90, rate: 16, range: 62, control: 45 },
    spec: { len: 0.14, h: 0.06, w: 0.035, barrel: 0.14, barrelR: 0.012, hg: 0, hgH: 0.04, stock: 0, grip: "pistol", mag: "cylinder", magZ: -0.01, magLen: 0.1, sight: "iron", muzzle: "none", action: "hammer", body: 0x4a4e57, accent: 0xffc93a },
  },
];

export const WEAPON_MAP: Record<string, WeaponDef> = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
