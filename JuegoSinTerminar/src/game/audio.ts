import * as THREE from "three";

type Sound = WeaponSound | string;
type WeaponSound = "ar" | "smg" | "shotgun" | "sniper" | "lmg" | "pistol" | "revolver" | "dmr" | "burst" | "pdw";

class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  noise!: AudioBuffer;
  volume = 0.7;
  listenerPos = new THREE.Vector3();
  listenerRight = new THREE.Vector3(1, 0, 0);

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  setListener(pos: THREE.Vector3, yaw: number) {
    this.listenerPos.copy(pos);
    this.listenerRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
  }

  private out(pos?: THREE.Vector3, vol = 1): { node: AudioNode; gain: number } | null {
    if (!this.ctx) return null;
    if (!pos) return { node: this.master, gain: vol };
    const dx = pos.x - this.listenerPos.x;
    const dy = pos.y - this.listenerPos.y;
    const dz = pos.z - this.listenerPos.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const att = 1 / (1 + (d / 14) * (d / 14));
    const g = vol * att;
    if (g < 0.01) return null;
    const pan = d > 0.5 ? THREE.MathUtils.clamp((dx * this.listenerRight.x + dz * this.listenerRight.z) / d, -1, 1) : 0;
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan * 0.9;
    p.connect(this.master);
    return { node: p, gain: g };
  }

  private noiseBurst(o: { node: AudioNode; gain: number }, t0: number, dur: number, type: BiquadFilterType, f0: number, f1: number, g: number, q = 1) {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    f.Q.value = q;
    const gn = c.createGain();
    gn.gain.setValueAtTime(0, t0);
    gn.gain.linearRampToValueAtTime(g * o.gain, t0 + 0.002);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(gn);
    gn.connect(o.node);
    src.start(t0, Math.random() * 0.5, dur + 0.05);
  }

  private tone(o: { node: AudioNode; gain: number }, t0: number, dur: number, f0: number, f1: number, g: number, type: OscillatorType = "sine") {
    const c = this.ctx!;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const gn = c.createGain();
    gn.gain.setValueAtTime(0, t0);
    gn.gain.linearRampToValueAtTime(g * o.gain, t0 + 0.003);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gn);
    gn.connect(o.node);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  shot(kind: WeaponSound, pos?: THREE.Vector3, vol = 1) {
    const o = this.out(pos, vol);
    if (!o) return;
    const t = this.ctx!.currentTime;
    switch (kind) {
      case "ar":
        this.noiseBurst(o, t, 0.16, "bandpass", 2600, 500, 0.9, 0.8);
        this.noiseBurst(o, t, 0.08, "highpass", 5000, 2000, 0.4);
        this.tone(o, t, 0.12, 190, 55, 0.9, "triangle");
        break;
      case "burst":
        this.noiseBurst(o, t, 0.13, "bandpass", 3200, 700, 0.85, 1);
        this.tone(o, t, 0.1, 230, 70, 0.8, "triangle");
        this.tone(o, t, 0.05, 1200, 400, 0.15, "square");
        break;
      case "smg":
        this.noiseBurst(o, t, 0.1, "bandpass", 3400, 900, 0.75, 1.1);
        this.tone(o, t, 0.07, 260, 90, 0.6, "triangle");
        break;
      case "pdw":
        this.noiseBurst(o, t, 0.07, "bandpass", 4200, 1400, 0.6, 1.4);
        this.tone(o, t, 0.05, 330, 130, 0.45, "triangle");
        break;
      case "lmg":
        this.noiseBurst(o, t, 0.22, "bandpass", 2000, 300, 1.0, 0.7);
        this.tone(o, t, 0.18, 130, 38, 1.1, "triangle");
        this.noiseBurst(o, t, 0.06, "highpass", 4500, 2000, 0.4);
        break;
      case "shotgun":
        this.noiseBurst(o, t, 0.34, "lowpass", 3800, 250, 1.3, 0.6);
        this.noiseBurst(o, t, 0.12, "highpass", 3000, 1000, 0.5);
        this.tone(o, t, 0.28, 110, 28, 1.4, "triangle");
        break;
      case "sniper":
        this.noiseBurst(o, t, 0.55, "lowpass", 4800, 160, 1.5, 0.5);
        this.tone(o, t, 0.45, 95, 24, 1.6, "triangle");
        this.tone(o, t + 0.02, 0.3, 2400, 200, 0.2, "sawtooth");
        break;
      case "dmr":
        this.noiseBurst(o, t, 0.28, "bandpass", 2400, 350, 1.1, 0.7);
        this.tone(o, t, 0.2, 150, 42, 1.1, "triangle");
        break;
      case "pistol":
        this.noiseBurst(o, t, 0.12, "bandpass", 2800, 700, 0.8, 1);
        this.tone(o, t, 0.1, 280, 95, 0.7, "triangle");
        break;
      case "revolver":
        this.noiseBurst(o, t, 0.4, "lowpass", 3600, 200, 1.3, 0.6);
        this.tone(o, t, 0.3, 120, 32, 1.3, "triangle");
        this.tone(o, t + 0.01, 0.12, 900, 150, 0.25, "square");
        break;
    }
  }

  tick(kind: "hit" | "head" | "shield" | "kill") {
    const o = this.out(undefined, 1);
    if (!o) return;
    const t = this.ctx!.currentTime;
    if (kind === "hit") this.tone(o, t, 0.06, 1500, 1100, 0.28, "square");
    if (kind === "head") {
      this.tone(o, t, 0.12, 2600, 2300, 0.35, "sine");
      this.tone(o, t, 0.06, 1800, 1500, 0.2, "square");
    }
    if (kind === "shield") {
      this.tone(o, t, 0.1, 1900, 1200, 0.3, "triangle");
      this.noiseBurst(o, t, 0.08, "highpass", 6000, 3000, 0.25);
    }
    if (kind === "kill") {
      this.tone(o, t, 0.1, 900, 900, 0.3, "square");
      this.tone(o, t + 0.09, 0.18, 1400, 1400, 0.3, "square");
    }
  }

  play(kind: Sound, pos?: THREE.Vector3, vol = 1) {
    const o = this.out(pos, vol);
    if (!o) return;
    const t = this.ctx!.currentTime;
    switch (kind) {
      case "click":
        this.noiseBurst(o, t, 0.025, "highpass", 3000, 2000, 0.4);
        this.tone(o, t, 0.03, 1800, 900, 0.18, "square");
        break;
      case "magout":
        this.noiseBurst(o, t, 0.07, "bandpass", 1500, 800, 0.5, 2);
        this.tone(o, t, 0.06, 420, 200, 0.3, "square");
        break;
      case "magin":
        this.noiseBurst(o, t, 0.06, "bandpass", 2200, 1200, 0.6, 2);
        this.tone(o, t, 0.08, 300, 140, 0.5, "square");
        this.tone(o, t + 0.05, 0.05, 900, 500, 0.2, "square");
        break;
      case "rack":
        this.noiseBurst(o, t, 0.05, "bandpass", 3000, 1500, 0.5, 2);
        this.noiseBurst(o, t + 0.07, 0.05, "bandpass", 2500, 1200, 0.6, 2);
        this.tone(o, t + 0.07, 0.06, 500, 220, 0.3, "square");
        break;
      case "shell":
        this.noiseBurst(o, t, 0.05, "bandpass", 2800, 1600, 0.4, 3);
        this.tone(o, t, 0.06, 700, 380, 0.25, "triangle");
        break;
      case "pump":
        this.noiseBurst(o, t, 0.07, "bandpass", 1200, 600, 0.6, 1.5);
        this.tone(o, t + 0.09, 0.07, 260, 110, 0.5, "square");
        break;
      case "bolt":
        this.noiseBurst(o, t, 0.06, "bandpass", 1600, 900, 0.5, 2);
        this.noiseBurst(o, t + 0.18, 0.06, "bandpass", 2000, 900, 0.6, 2);
        this.tone(o, t + 0.2, 0.08, 280, 120, 0.4, "square");
        break;
      case "draw":
        this.noiseBurst(o, t, 0.12, "bandpass", 900, 1800, 0.3, 1);
        this.tone(o, t + 0.08, 0.05, 600, 300, 0.2, "square");
        break;
      case "step":
        this.noiseBurst(o, t, 0.07, "lowpass", 700, 200, 0.35, 0.7);
        break;
      case "land":
        this.noiseBurst(o, t, 0.15, "lowpass", 600, 100, 0.7, 0.7);
        this.tone(o, t, 0.12, 90, 40, 0.5, "sine");
        break;
      case "jump":
        this.noiseBurst(o, t, 0.1, "lowpass", 500, 250, 0.25, 0.7);
        break;
      case "slide":
        this.noiseBurst(o, t, 0.5, "bandpass", 900, 300, 0.4, 0.8);
        break;
      case "hurt":
        this.tone(o, t, 0.15, 180, 80, 0.5, "sawtooth");
        this.noiseBurst(o, t, 0.1, "lowpass", 800, 200, 0.5);
        break;
      case "shieldbreak":
        this.noiseBurst(o, t, 0.4, "bandpass", 4000, 800, 0.6, 1.2);
        this.tone(o, t, 0.3, 1200, 200, 0.4, "sawtooth");
        break;
      case "impact":
        this.noiseBurst(o, t, 0.06, "bandpass", 2400, 900, 0.5, 1.5);
        break;
      case "explosion":
        this.noiseBurst(o, t, 0.9, "lowpass", 2400, 80, 2.0, 0.6);
        this.tone(o, t, 0.7, 90, 20, 1.8, "sine");
        break;
      case "whoosh":
        this.noiseBurst(o, t, 0.35, "bandpass", 400, 3000, 0.5, 1);
        break;
      case "dash":
        this.noiseBurst(o, t, 0.3, "bandpass", 3500, 600, 0.7, 0.8);
        this.tone(o, t, 0.2, 300, 800, 0.2, "sawtooth");
        break;
      case "pad":
        this.tone(o, t, 0.35, 180, 700, 0.5, "sine");
        this.noiseBurst(o, t, 0.2, "highpass", 2000, 5000, 0.3);
        break;
      case "launch":
        this.tone(o, t, 0.4, 250, 1100, 0.5, "triangle");
        this.noiseBurst(o, t, 0.35, "bandpass", 1000, 4000, 0.5, 0.8);
        break;
      case "deploy":
        this.tone(o, t, 0.15, 140, 90, 0.5, "square");
        this.noiseBurst(o, t, 0.12, "lowpass", 1500, 300, 0.5);
        this.tone(o, t + 0.12, 0.2, 500, 900, 0.3, "triangle");
        break;
      case "shieldup":
        this.tone(o, t, 0.5, 300, 900, 0.5, "sine");
        this.tone(o, t + 0.05, 0.5, 450, 1350, 0.3, "triangle");
        break;
      case "phase":
        this.tone(o, t, 0.6, 900, 80, 0.6, "sine");
        this.noiseBurst(o, t, 0.5, "bandpass", 3000, 300, 0.4, 1);
        break;
      case "unphase":
        this.tone(o, t, 0.4, 80, 700, 0.5, "sine");
        break;
      case "scan":
        this.tone(o, t, 0.8, 200, 1600, 0.4, "sine");
        this.tone(o, t + 0.05, 0.7, 400, 2400, 0.2, "triangle");
        break;
      case "beep":
        this.tone(o, t, 0.1, 1400, 1400, 0.3, "square");
        break;
      case "mine":
        this.tone(o, t, 0.1, 1200, 1200, 0.3, "square");
        this.tone(o, t + 0.12, 0.1, 1600, 1600, 0.3, "square");
        break;
      case "ult":
        this.tone(o, t, 0.9, 120, 480, 0.7, "sawtooth");
        this.tone(o, t + 0.1, 0.8, 240, 960, 0.5, "triangle");
        this.noiseBurst(o, t, 0.7, "bandpass", 500, 4000, 0.5, 1);
        break;
      case "ultready":
        this.tone(o, t, 0.15, 660, 660, 0.35, "sine");
        this.tone(o, t + 0.12, 0.15, 880, 880, 0.35, "sine");
        this.tone(o, t + 0.24, 0.3, 1320, 1320, 0.4, "sine");
        break;
      case "fire":
        this.noiseBurst(o, t, 0.5, "bandpass", 700, 400, 0.5, 0.6);
        break;
      case "heal":
        this.tone(o, t, 0.5, 500, 1000, 0.35, "sine");
        this.tone(o, t + 0.2, 0.5, 750, 1500, 0.25, "sine");
        break;
      case "turret":
        this.noiseBurst(o, t, 0.07, "bandpass", 3000, 1200, 0.45, 1.2);
        this.tone(o, t, 0.05, 400, 150, 0.3, "square");
        break;
      case "death":
        this.tone(o, t, 0.5, 220, 40, 0.5, "sawtooth");
        break;
      case "ui":
        this.tone(o, t, 0.06, 900, 1300, 0.25, "triangle");
        break;
      case "warn":
        this.tone(o, t, 0.12, 440, 440, 0.4, "square");
        this.tone(o, t + 0.14, 0.12, 330, 330, 0.4, "square");
        break;
    }
  }
}

export const audio = new AudioEngine();
