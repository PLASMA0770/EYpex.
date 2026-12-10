export type LegendId = "blitz" | "rook" | "wisp" | "hex" | "ember" | "sera";

export interface AbilityInfo {
  name: string;
  desc: string;
  cd: number; // cooldown (s) — for ultimates: charge time
  icon: string;
}

export interface LegendDef {
  id: LegendId;
  name: string;
  title: string;
  role: string;
  tagline: string;
  color: number;
  color2: number;
  accent: number;
  css: string;
  css2: string;
  cssAccent: string;
  passive: { name: string; desc: string };
  q: AbilityInfo;
  e: AbilityInfo;
  x: AbilityInfo;
  stats: { mobility: number; durability: number; utility: number; firepower: number };
  moveMul: number;
  maxShield: number;
  dmgTaken: number;
  style: string;
}

export const LEGENDS: Record<LegendId, LegendDef> = {
  blitz: {
    id: "blitz",
    name: "BLITZ",
    title: "Kai «Blitz» Okafor",
    role: "Escaramuzador",
    tagline: "Si te quedas quieto, ya llegas tarde.",
    color: 0xff8a1f,
    color2: 0x20242e,
    accent: 0x35e6ff,
    css: "#ff8a1f",
    css2: "#20242e",
    cssAccent: "#35e6ff",
    passive: {
      name: "Paso Veloz",
      desc: "+10% velocidad de movimiento, cambio de arma 40% más rápido y los deslizamientos conservan más impulso.",
    },
    q: { name: "Dash Relámpago", desc: "Una ráfaga de velocidad en la dirección en que te mueves. Perfecto para cerrar distancia o escapar.", cd: 9, icon: "Wind" },
    e: { name: "Plataforma Catapulta", desc: "Despliega una plataforma que lanza por los aires a cualquiera que la pise. Rutas imposibles.", cd: 20, icon: "ChevronsUp" },
    x: { name: "Sobrecarga", desc: "10s de caos: +30% velocidad, +25% cadencia de disparo y recargas casi instantáneas.", cd: 95, icon: "Gauge" },
    stats: { mobility: 98, durability: 40, utility: 55, firepower: 72 },
    moveMul: 1.1,
    maxShield: 50,
    dmgTaken: 1.0,
    style: "Agresivo · Flanqueos · Alta movilidad",
  },
  rook: {
    id: "rook",
    name: "ROOK",
    title: "Marta «Rook» Valdés",
    role: "Defensora",
    tagline: "Yo soy el muro. Tú, el problema.",
    color: 0x3a6fd8,
    color2: 0x232834,
    accent: 0xffc93a,
    css: "#3a6fd8",
    css2: "#232834",
    cssAccent: "#ffc93a",
    passive: {
      name: "Fortificada",
      desc: "Recibe 12% menos de daño y tiene +25 de escudo máximo. Quedarse quieto o agachado reduce otro 15%.",
    },
    q: { name: "Sobrecarga Aegis", desc: "Recarga al instante 60 de escudo (puede superar el máximo) y resistes un 30% más durante 4s.", cd: 24, icon: "ShieldPlus" },
    e: { name: "Muro de Barrera", desc: "Levanta un muro de energía de 9s. Bloquea las balas enemigas, pero las tuyas lo atraviesan.", cd: 26, icon: "BrickWall" },
    x: { name: "Torreta Centinela", desc: "Despliega una torreta autónoma de 25s que dispara a cualquier enemigo a la vista.", cd: 110, icon: "Cctv" },
    stats: { mobility: 30, durability: 98, utility: 70, firepower: 60 },
    moveMul: 0.95,
    maxShield: 75,
    dmgTaken: 0.88,
    style: "Defensivo · Control de zona · Aguante",
  },
  wisp: {
    id: "wisp",
    name: "WISP",
    title: "Yuna «Wisp» Hayashi",
    role: "Embaucadora",
    tagline: "No me ves. Y cuando me veas, será tarde.",
    color: 0x8a4cff,
    color2: 0x14101f,
    accent: 0xe14bff,
    css: "#8a4cff",
    css2: "#14101f",
    cssAccent: "#e14bff",
    passive: {
      name: "Sexto Sentido",
      desc: "Tus pasos no hacen ruido y una alerta violeta te avisa cuando un enemigo te tiene en su mira.",
    },
    q: { name: "Señuelo Holográfico", desc: "Lanza un clon holográfico que corre hacia delante. Los enemigos lo atacan como si fueras tú.", cd: 18, icon: "Copy" },
    e: { name: "Salto de Fase", desc: "2.6s en el vacío: invulnerable, invisible y más rápida. No puedes disparar.", cd: 22, icon: "Ghost" },
    x: { name: "Legión Fantasma", desc: "Crea 4 señuelos en abanico y te vuelves invisible 4s. Nadie sabrá cuál es la real.", cd: 105, icon: "Layers" },
    stats: { mobility: 80, durability: 35, utility: 90, firepower: 55 },
    moveMul: 1.03,
    maxShield: 50,
    dmgTaken: 1.0,
    style: "Sigilo · Engaño · Emboscadas",
  },
  hex: {
    id: "hex",
    name: "HEX",
    title: "Dr. Elias «Hex» Brandt",
    role: "Rastreador",
    tagline: "Todos dejan huellas. Yo las leo.",
    color: 0x4fbf5b,
    color2: 0x1c2a22,
    accent: 0xb6ff3a,
    css: "#4fbf5b",
    css2: "#1c2a22",
    cssAccent: "#b6ff3a",
    passive: {
      name: "Instinto Depredador",
      desc: "Los enemigos a los que dañas quedan marcados a través de paredes durante 3.5s, y ves su posición exacta.",
    },
    q: { name: "Pulso de Escaneo", desc: "Una onda revela a todos los enemigos en 45m durante 5s, incluso tras paredes.", cd: 20, icon: "Radar" },
    e: { name: "Mina de Captura", desc: "Planta una mina (máx. 2). Al pisarla: 25 de daño, ralentiza 55% y revela al enemigo.", cd: 15, icon: "Bomb" },
    x: { name: "Marca del Cazador", desc: "12s: todos los enemigos en 90m quedan revelados y reciben +22% de daño. Tú corres +10%.", cd: 100, icon: "ScanEye" },
    stats: { mobility: 55, durability: 50, utility: 98, firepower: 66 },
    moveMul: 1.0,
    maxShield: 50,
    dmgTaken: 1.0,
    style: "Información · Trampas · Caza",
  },
  ember: {
    id: "ember",
    name: "EMBER",
    title: "Lucía «Ember» Navarro",
    role: "Demoledora",
    tagline: "Que arda todo. Yo traigo las cerillas.",
    color: 0xe8352b,
    color2: 0x1a1414,
    accent: 0xffa21f,
    css: "#e8352b",
    css2: "#1a1414",
    cssAccent: "#ffa21f",
    passive: {
      name: "Pirómana",
      desc: "Inmune al fuego propio y de aliados. Cada eliminación te cura 20 de vida con una oleada de calor.",
    },
    q: { name: "Granada Incendiaria", desc: "Lanza una granada que crea una zona de fuego de 6s. Ideal para sacar enemigos de su cobertura.", cd: 13, icon: "Flame" },
    e: { name: "Muro de Llamas", desc: "Traza una línea de fuego de 8s frente a ti. Cualquiera que la cruce se quema.", cd: 24, icon: "Waves" },
    x: { name: "Bombardeo en Alfombra", desc: "Marca una zona: tras 1.5s una lluvia de proyectiles de artillería cae durante 5s.", cd: 115, icon: "Rocket" },
    stats: { mobility: 50, durability: 55, utility: 60, firepower: 92 },
    moveMul: 1.0,
    maxShield: 50,
    dmgTaken: 1.0,
    style: "Ofensivo · Zonas de fuego · Presión",
  },
  sera: {
    id: "sera",
    name: "SERA",
    title: "Dra. Amara «Sera» Okonkwo-Reyes",
    role: "Soporte",
    tagline: "Mientras yo respire, tu equipo también.",
    color: 0xeaf6f4,
    color2: 0x1fa89a,
    accent: 0x3dffb0,
    css: "#3dd9c4",
    css2: "#1fa89a",
    cssAccent: "#3dffb0",
    passive: {
      name: "Médica de Campo",
      desc: "Regenera 2 de vida por segundo tras 4s sin recibir daño. Las curas de sus habilidades son un 20% más potentes.",
    },
    q: { name: "Oleada Nano", desc: "Te cura 45 de vida durante 2s, repone 20 de escudo y cura a los aliados cercanos.", cd: 19, icon: "HeartPulse" },
    e: { name: "Pozo Gravitatorio", desc: "Lanza una esfera que atrae y ralentiza a los enemigos durante 5s mientras les daña.", cd: 21, icon: "Orbit" },
    x: { name: "Santuario", desc: "Crea una cúpula de 14s: tú y tus aliados regeneráis 9 de vida por segundo y recibís 25% menos daño.", cd: 105, icon: "Sparkles" },
    stats: { mobility: 50, durability: 60, utility: 85, firepower: 48 },
    moveMul: 1.0,
    maxShield: 50,
    dmgTaken: 1.0,
    style: "Soporte · Control · Resistencia",
  },
};

export const LEGEND_LIST: LegendDef[] = [LEGENDS.blitz, LEGENDS.rook, LEGENDS.wisp, LEGENDS.hex, LEGENDS.ember, LEGENDS.sera];
