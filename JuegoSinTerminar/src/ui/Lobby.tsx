import { useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Swords, Play, Shield, Zap, Target, Users, Volume2, Gauge as GaugeIcon, Eye, Check, ChevronRight, Keyboard } from "lucide-react";
import { LobbyScene } from "../game/lobbyscene";
import { LEGEND_LIST, LEGENDS, type LegendId } from "../game/legends";
import { WEAPONS, WEAPON_MAP } from "../game/weapons";
import type { GameOpts } from "../game/game";
import { AbilityIcon } from "./icons";

export interface Settings {
  sens: number;
  fov: number;
  volume: number;
}
export const loadSettings = (): Settings => {
  try {
    const s = JSON.parse(localStorage.getItem("riftline_settings") || "{}");
    return { sens: s.sens ?? 1, fov: s.fov ?? 100, volume: s.volume ?? 0.7 };
  } catch {
    return { sens: 1, fov: 100, volume: 0.7 };
  }
};
export const saveSettings = (s: Settings) => localStorage.setItem("riftline_settings", JSON.stringify(s));

const DIFFS = [
  { id: 0.25, name: "Recluta", desc: "Reflejos lentos, puntería errática" },
  { id: 0.5, name: "Veterano", desc: "Un rival decente y humano" },
  { id: 0.75, name: "Élite", desc: "Rápidos, precisos, usan cobertura" },
  { id: 0.95, name: "Leyenda", desc: "Casi sin errores. Suerte." },
];

function Bar({ v, color, label }: { v: number; color: string; label: string }) {
  return (
    <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-white/60">
      <span className="w-20 shrink-0">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${v}%`, background: color, boxShadow: `0 0 10px ${color}` }} />
      </div>
    </div>
  );
}

export default function Lobby({ onPlay, initial }: { onPlay: (o: GameOpts) => void; initial: Settings }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<LobbyScene | null>(null);
  const [legend, setLegend] = useState<LegendId>("blitz");
  const [mode, setMode] = useState<"practice" | "tdm">("tdm");
  const [diff, setDiff] = useState(0.5);
  const [loadout, setLoadout] = useState<[string, string]>(["falcon", "sidewinder"]);
  const [slot, setSlot] = useState(0);
  const [tab, setTab] = useState<"legend" | "weapons" | "settings">("legend");
  const [settings, setSettings] = useState<Settings>(initial);
  const [hoverWeapon, setHoverWeapon] = useState<string | null>(null);

  const L = LEGENDS[legend];
  const squad = useMemo(() => {
    const others = LEGEND_LIST.filter((l) => l.id !== legend).map((l) => l.id);
    return others.sort(() => Math.random() - 0.5).slice(0, 2);
  }, [legend]);

  useEffect(() => {
    const s = new LobbyScene(canvasRef.current!);
    sceneRef.current = s;
    s.start();
    return () => s.dispose();
  }, []);
  useEffect(() => {
    sceneRef.current?.setLegend(legend, loadout[0]);
    sceneRef.current?.setSquad(mode === "tdm" ? squad : []);
  }, [legend, loadout, squad, mode]);
  useEffect(() => saveSettings(settings), [settings]);

  const play = () => {
    const ids = LEGEND_LIST.map((l) => l.id);
    const pick = () => ids[Math.floor(Math.random() * ids.length)];
    onPlay({
      mode, legend, loadout, difficulty: diff, sens: settings.sens, fov: settings.fov, volume: settings.volume,
      squad, enemies: [pick(), pick(), pick()],
    });
  };

  const hw = hoverWeapon ? WEAPON_MAP[hoverWeapon] : null;

  return (
    <div className="relative h-screen w-screen select-none overflow-hidden bg-[#07070f] text-white" style={{ fontFamily: "'Bahnschrift','Segoe UI','Arial Narrow',Arial,sans-serif" }}>
      <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at 50% 35%, ${L.css}33 0%, transparent 55%), radial-gradient(ellipse at 20% 90%, #35e6ff18 0%, transparent 50%), linear-gradient(180deg,#0a0a18 0%,#120a1e 60%,#0a0710 100%)` }} />
      <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg,#fff 1px, transparent 1px)", backgroundSize: "60px 60px", maskImage: "radial-gradient(ellipse at 50% 60%, #000 0%, transparent 70%)" }} />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/50" />

      {/* header */}
      <div className="pointer-events-none absolute left-0 right-0 top-0 flex items-start justify-between px-8 pt-5">
        <div>
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-lg" style={{ background: `linear-gradient(135deg, ${L.css}, ${L.cssAccent})`, boxShadow: `0 0 24px ${L.css}88` }}>
              <Crosshair size={22} className="text-black" strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-3xl font-black italic leading-none tracking-tighter" style={{ textShadow: `0 0 22px ${L.css}aa` }}>RIFTLINE</div>
              <div className="text-[10px] font-bold uppercase tracking-[0.4em] text-white/50">Legends · Arena Shooter</div>
            </div>
          </div>
        </div>
        <div className="text-right text-[11px] uppercase tracking-widest text-white/50">
          <div className="flex items-center justify-end gap-2"><Users size={12} /> Escuadrón listo</div>
          <div className="mt-1 text-white/30">Arrastra para rotar a la leyenda</div>
        </div>
      </div>

      {/* left column */}
      <div className="absolute bottom-24 left-8 top-24 flex w-[300px] flex-col gap-4">
        <section>
          <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.3em] text-white/50">Modo de juego</h3>
          <div className="flex flex-col gap-2">
            {[
              { id: "tdm" as const, name: "Escuadrón Skirmish", sub: "3 vs 3 · Primero a 30 · Respawn", icon: <Swords size={20} /> },
              { id: "practice" as const, name: "Campo de Práctica", sub: "Prueba armas, habilidades y bots", icon: <Target size={20} /> },
            ].map((m) => (
              <button key={m.id} onClick={() => setMode(m.id)}
                className="group relative flex items-center gap-3 overflow-hidden rounded-xl border px-4 py-3 text-left backdrop-blur-md transition-all hover:translate-x-1"
                style={{ borderColor: mode === m.id ? L.css : "rgba(255,255,255,0.1)", background: mode === m.id ? `linear-gradient(90deg, ${L.css}30, rgba(0,0,0,0.4))` : "rgba(0,0,0,0.45)", boxShadow: mode === m.id ? `0 0 24px ${L.css}30` : "none" }}>
                <div className="grid h-10 w-10 place-items-center rounded-lg" style={{ background: mode === m.id ? L.css : "rgba(255,255,255,0.08)", color: mode === m.id ? "#000" : "#fff" }}>{m.icon}</div>
                <div>
                  <div className="text-sm font-extrabold uppercase tracking-wide">{m.name}</div>
                  <div className="text-[11px] text-white/50">{m.sub}</div>
                </div>
                {mode === m.id && <Check size={16} className="ml-auto" style={{ color: L.css }} />}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.3em] text-white/50">Nivel de los bots</h3>
          <div className="grid grid-cols-2 gap-2">
            {DIFFS.map((d) => (
              <button key={d.id} onClick={() => setDiff(d.id)} title={d.desc}
                className="rounded-lg border px-3 py-2 text-left text-xs font-bold uppercase tracking-wider backdrop-blur-md transition-all hover:brightness-125"
                style={{ borderColor: diff === d.id ? L.css : "rgba(255,255,255,0.1)", background: diff === d.id ? `${L.css}28` : "rgba(0,0,0,0.45)" }}>
                {d.name}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-white/40">{DIFFS.find((d) => d.id === diff)?.desc}</p>
        </section>

        <section>
          <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.3em] text-white/50">Equipamiento</h3>
          <div className="flex flex-col gap-2">
            {[0, 1].map((i) => {
              const w = WEAPON_MAP[loadout[i]];
              return (
                <button key={i} onClick={() => { setSlot(i); setTab("weapons"); }}
                  className="flex items-center gap-3 rounded-xl border px-4 py-2.5 text-left backdrop-blur-md transition-all hover:translate-x-1"
                  style={{ borderColor: slot === i && tab === "weapons" ? L.css : "rgba(255,255,255,0.1)", background: "rgba(0,0,0,0.5)" }}>
                  <div className="grid h-7 w-7 place-items-center rounded bg-white/10 text-xs font-black">{i + 1}</div>
                  <div className="flex-1">
                    <div className="text-sm font-extrabold uppercase">{w.name}</div>
                    <div className="text-[11px] text-white/50">{w.cls}</div>
                  </div>
                  <ChevronRight size={16} className="text-white/40" />
                </button>
              );
            })}
          </div>
        </section>

        <div className="mt-auto flex items-center gap-2 rounded-lg bg-black/40 px-3 py-2 text-[10px] uppercase tracking-wider text-white/45 backdrop-blur">
          <Keyboard size={14} />
          WASD · Shift correr · C deslizar · Q/E/X habilidades · R recargar · F interactuar · H curar
        </div>
      </div>

      {/* center title */}
      <div className="pointer-events-none absolute bottom-24 left-1/2 w-[560px] -translate-x-1/2 text-center">
        <div className="text-[11px] font-bold uppercase tracking-[0.5em]" style={{ color: L.cssAccent }}>{L.role}</div>
        <div className="text-7xl font-black italic leading-none tracking-tighter" style={{ color: "#fff", textShadow: `0 0 40px ${L.css}, 0 4px 0 ${L.css}66` }}>{L.name}</div>
        <div className="mt-1 text-sm italic text-white/60">«{L.tagline}»</div>
      </div>

      {/* right panel */}
      <div className="absolute bottom-24 right-8 top-24 flex w-[390px] flex-col rounded-2xl border border-white/10 bg-black/55 backdrop-blur-xl">
        <div className="flex border-b border-white/10">
          {([["legend", "Leyendas"], ["weapons", "Armas"], ["settings", "Ajustes"]] as const).map(([k, n]) => (
            <button key={k} onClick={() => setTab(k)} className="flex-1 px-3 py-3 text-xs font-black uppercase tracking-[0.2em] transition-colors"
              style={{ color: tab === k ? "#fff" : "rgba(255,255,255,0.4)", borderBottom: `2px solid ${tab === k ? L.css : "transparent"}` }}>{n}</button>
          ))}
        </div>

        {tab === "legend" && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <div className="grid grid-cols-6 gap-2">
              {LEGEND_LIST.map((l) => (
                <button key={l.id} onClick={() => setLegend(l.id)} title={l.name}
                  className="relative aspect-square overflow-hidden rounded-lg border transition-all hover:scale-105"
                  style={{ borderColor: legend === l.id ? l.css : "rgba(255,255,255,0.12)", background: `linear-gradient(160deg, ${l.css}, ${l.css2})`, boxShadow: legend === l.id ? `0 0 18px ${l.css}` : "none", transform: legend === l.id ? "translateY(-3px)" : undefined }}>
                  <div className="absolute inset-0 grid place-items-center text-lg font-black text-black/70 mix-blend-overlay">{l.name[0]}</div>
                  <div className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-center text-[8px] font-black tracking-wider">{l.name}</div>
                </button>
              ))}
            </div>
            <div>
              <div className="text-xl font-black uppercase italic">{L.title}</div>
              <div className="text-[11px] uppercase tracking-widest text-white/45">{L.style}</div>
            </div>
            <div className="space-y-1.5">
              <Bar v={L.stats.mobility} color={L.css} label="Movilidad" />
              <Bar v={L.stats.durability} color={L.css} label="Aguante" />
              <Bar v={L.stats.utility} color={L.css} label="Utilidad" />
              <Bar v={L.stats.firepower} color={L.css} label="Ofensiva" />
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="mb-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.25em]" style={{ color: L.cssAccent }}><Shield size={12} /> Pasiva · {L.passive.name}</div>
              <p className="text-xs leading-relaxed text-white/75">{L.passive.desc}</p>
            </div>
            {([["q", "Q", L.q], ["e", "E", L.e], ["x", "X", L.x]] as const).map(([k, key, ab]) => (
              <div key={k} className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3" style={k === "x" ? { borderColor: `${L.css}66`, background: `${L.css}14` } : undefined}>
                <div className="relative grid h-12 w-12 shrink-0 place-items-center rounded-lg" style={{ background: `linear-gradient(145deg, ${L.css}, ${L.css2})` }}>
                  <AbilityIcon name={ab.icon} size={24} className="text-white drop-shadow" />
                  <div className="absolute -bottom-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded bg-black text-[10px] font-black ring-1 ring-white/30">{key}</div>
                </div>
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-black uppercase tracking-wide">{ab.name}</span>
                    <span className="text-[10px] text-white/40">{k === "x" ? `carga ${ab.cd}s` : `${ab.cd}s`}</span>
                  </div>
                  <p className="text-[11px] leading-snug text-white/60">{ab.desc}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "weapons" && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
            <div className="flex gap-2">
              {[0, 1].map((i) => (
                <button key={i} onClick={() => setSlot(i)} className="flex-1 rounded-lg border px-3 py-2 text-left text-xs font-black uppercase tracking-wider transition-all"
                  style={{ borderColor: slot === i ? L.css : "rgba(255,255,255,0.12)", background: slot === i ? `${L.css}28` : "rgba(255,255,255,0.04)" }}>
                  <span className="text-white/40">Ranura {i + 1}</span>
                  <div>{WEAPON_MAP[loadout[i]].name}</div>
                </button>
              ))}
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto pr-1">
              {WEAPONS.map((w) => {
                const sel = loadout[slot] === w.id;
                return (
                  <button key={w.id} onMouseEnter={() => setHoverWeapon(w.id)} onMouseLeave={() => setHoverWeapon(null)}
                    onClick={() => setLoadout((lo) => { const n: [string, string] = [...lo] as [string, string]; n[slot] = w.id; return n; })}
                    className="rounded-lg border p-2.5 text-left transition-all hover:brightness-125"
                    style={{ borderColor: sel ? L.css : "rgba(255,255,255,0.1)", background: sel ? `${L.css}20` : "rgba(255,255,255,0.04)" }}>
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-black uppercase">{w.name}</div>
                        <div className="text-[10px] uppercase tracking-widest text-white/45">{w.cls} · {w.mode === "auto" ? "Auto" : w.mode === "burst" ? "Ráfaga" : w.mode === "semi" ? "Semi" : w.mode === "pump" ? "Bombeo" : "Cerrojo"}</div>
                      </div>
                      <div className="h-6 w-6 rounded" style={{ background: `#${w.spec.accent.toString(16).padStart(6, "0")}`, boxShadow: `0 0 12px #${w.spec.accent.toString(16).padStart(6, "0")}88` }} />
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                      <Bar v={w.stats.dmg} color={L.css} label="Daño" />
                      <Bar v={w.stats.rate} color={L.css} label="Cadencia" />
                      <Bar v={w.stats.range} color={L.css} label="Alcance" />
                      <Bar v={w.stats.control} color={L.css} label="Control" />
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="min-h-[2.2em] text-[11px] leading-snug text-white/50">{hw ? hw.desc : "Elige un arma para la ranura seleccionada. En el campo de práctica puedes probarlas todas."}</p>
          </div>
        )}

        {tab === "settings" && (
          <div className="flex flex-1 flex-col gap-5 p-5">
            {[
              { k: "sens" as const, label: "Sensibilidad", icon: <Eye size={14} />, min: 0.2, max: 3, step: 0.05, fmt: (v: number) => v.toFixed(2) },
              { k: "fov" as const, label: "Campo de visión", icon: <GaugeIcon size={14} />, min: 80, max: 120, step: 1, fmt: (v: number) => `${v}°` },
              { k: "volume" as const, label: "Volumen", icon: <Volume2 size={14} />, min: 0, max: 1, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
            ].map((s) => (
              <div key={s.k}>
                <div className="mb-1 flex items-center justify-between text-xs font-bold uppercase tracking-widest text-white/60">
                  <span className="flex items-center gap-2">{s.icon}{s.label}</span>
                  <span style={{ color: L.cssAccent }}>{s.fmt(settings[s.k])}</span>
                </div>
                <input type="range" min={s.min} max={s.max} step={s.step} value={settings[s.k]} onChange={(e) => setSettings({ ...settings, [s.k]: parseFloat(e.target.value) })} className="w-full" style={{ accentColor: L.css }} />
              </div>
            ))}
            <div className="mt-2 rounded-lg border border-white/10 bg-white/[0.04] p-3 text-[11px] leading-relaxed text-white/55">
              <div className="mb-1 font-black uppercase tracking-widest text-white/70">Controles</div>
              WASD mover · Ratón apuntar · Clic izq. disparar · Clic der. apuntar (ADS) · Shift correr · C / Ctrl agacharse (corriendo = deslizarse) · Espacio saltar · R recargar · 1 / 2 / rueda cambiar arma · Q / E habilidades · X definitiva · H kit médico · F equipar arma (práctica) · G / K bots (práctica) · J reiniciar habilidades (práctica) · Tab marcador · Flechas: mirar con teclado
            </div>
          </div>
        )}
      </div>

      {/* play bar */}
      <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-8 pb-6">
        <div className="flex items-center gap-3">
          {mode === "tdm" && (
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/50 px-3 py-2 backdrop-blur">
              <Users size={16} className="text-white/50" />
              <span className="text-[11px] font-bold uppercase tracking-widest text-white/50">Escuadrón</span>
              {[legend, ...squad].map((id, i) => (
                <span key={i} className="rounded px-2 py-0.5 text-[10px] font-black uppercase" style={{ background: `${LEGENDS[id].css}33`, color: LEGENDS[id].css, border: `1px solid ${LEGENDS[id].css}66` }}>{LEGENDS[id].name}</span>
              ))}
            </div>
          )}
        </div>
        <button onClick={play}
          className="group relative flex items-center gap-3 overflow-hidden rounded-xl px-14 py-4 text-2xl font-black uppercase italic tracking-wider text-black transition-all hover:scale-[1.03] active:scale-95"
          style={{ background: `linear-gradient(100deg, ${L.css}, ${L.cssAccent})`, boxShadow: `0 0 40px ${L.css}77, inset 0 -4px 0 rgba(0,0,0,0.25)`, clipPath: "polygon(4% 0, 100% 0, 96% 100%, 0 100%)" }}>
          <Play size={26} fill="currentColor" />
          {mode === "practice" ? "Entrar al campo" : "Iniciar partida"}
          <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
        </button>
        <div className="flex w-[300px] items-center justify-end gap-2 text-[11px] uppercase tracking-widest text-white/40">
          <Zap size={14} /> Ult cargada en práctica
        </div>
      </div>
    </div>
  );
}
