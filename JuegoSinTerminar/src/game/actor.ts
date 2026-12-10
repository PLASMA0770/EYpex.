import * as THREE from "three";
import type { LegendDef } from "./legends";
import type { WeaponDef } from "./weapons";
import type { CharModel } from "./characters";
import type { BotBrain } from "./bots";

export type Kind = "player" | "bot" | "dummy" | "decoy" | "turret";

export interface Input {
  wish: THREE.Vector3;
  sprint: boolean;
  crouch: boolean;
  jump: boolean;
  fire: boolean;
  ads: boolean;
  reload: boolean;
  heal: boolean;
}

export interface WState {
  def: WeaponDef;
  ammo: number;
  cd: number;
  reloading: boolean;
  relT: number;
  relDur: number;
  loaded: number;
  burstLeft: number;
  burstWait: number;
  heat: number;
  recIdx: number;
  lastShot: number;
}

export function makeW(def: WeaponDef): WState {
  return { def, ammo: def.mag, cd: 0, reloading: false, relT: 0, relDur: 1, loaded: 0, burstLeft: 0, burstWait: 0, heat: 0, recIdx: 0, lastShot: -99 };
}

export class Actor {
  static next = 1;
  id = Actor.next++;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  r = 0.38;
  h = 1.8;
  onGround = true;
  landVel = 0;
  yaw = 0;
  pitch = 0;
  rec = { pitch: 0, yaw: 0 };
  hp = 100;
  maxHp = 100;
  shield = 50;
  maxShield = 50;
  alive = true;
  deadT = -1;
  respawnT = 0;
  weapons: WState[] = [];
  cur = 0;
  input: Input = { wish: new THREE.Vector3(), sprint: false, crouch: false, jump: false, fire: false, ads: false, reload: false, heal: false };
  firePrev = false;
  crouchPrev = false;
  crouchAmt = 0;
  sliding = false;
  slideDir = new THREE.Vector3();
  slideSpeed = 0;
  slideT = 0;
  sprinting = false;
  adsAmt = 0;
  cd = { q: 0, e: 0 };
  cdMax = { q: 1, e: 1 };
  ult = 0;
  healCd = 0;
  healT = 0;
  fx: Record<string, number> = {};
  slowMul = 1;
  revealUntil: [number, number] = [0, 0];
  markUntil = 0;
  markTeam = -1;
  model: CharModel | null = null;
  tag: THREE.Sprite | null = null;
  obj: THREE.Object3D | null = null;
  sliding0 = false;
  sprintLockAds = false;
  tagHp = -1;
  brain: BotBrain | null = null;
  kills = 0;
  deaths = 0;
  dmgDealt = 0;
  lastDmgT = -99;
  lastAttacker: Actor | null = null;
  dashT = 0;
  dashDir = new THREE.Vector3();
  stepAcc = 0;
  recoilVis = 0;
  swapT = 0;
  sprintLock = 0;
  alertUntil = 0;
  owner: Actor | null = null;
  life = 0;
  dummy: { x0: number; x1: number; speed: number; dir: number; home: THREE.Vector3 } | null = null;
  beacon = false;
  jumpCd = 0;
  slideCd = 0;
  padCd = 0;
  spawnPos = new THREE.Vector3();
  regenT = 0;
  lastSeenByPlayer = -99;

  constructor(public name: string, public kind: Kind, public team: number, public legend: LegendDef) {}

  get weapon(): WState {
    return this.weapons[this.cur];
  }
  get eyeH() {
    return this.h - 0.12;
  }
  get isPlayer() {
    return this.kind === "player";
  }
  get total() {
    return this.hp + this.shield;
  }
}
