import { useEffect, useRef, useState } from "react";
import { Game, type GameOpts, type HudState } from "../game/game";
import { LEGENDS } from "../game/legends";
import { AbilityIcon } from "./icons";
import { saveSettings, type Settings } from "./Lobby";
import { Heart, Play, LogOut, Skull, RotateCcw } from "lucide-react";

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function AbilityBox({ k, icon, cd, max, color, ready, charge }: { k: string; icon: string; cd?: number; max?: number; color: string; ready: boolean; charge?: number }) {
  const frac = charge !== undefined ? charge : max ? 1 - cd! / max : 1;
  return (
    <div className="relative">
      <div
        className="relative grid h-[58px] w-[58px] place-items-center overflow-hidden rounded-xl border-2 backdrop-blur"
        style={{
          borderColor: ready ? color : "rgba(255,255,255,0.25)",
          background: "rgba(8,10,16,0.75)",
          boxShadow: ready ? `0 0 ${k === "X" ? 26 : 14}px ${color}aa, inset 0 0 14px ${color}44` : "none",
          animation: ready && k === "X" ? "pulseGlow 1.1s ease-in-out infinite" : undefined,
        }}
      >
        <div className="absolute inset-x-0 bottom-0 transition-all" style={{ height: `${frac * 100}%`, background: `${color}${ready ? "55" : "30"}` }} />
        <AbilityIcon name={icon} size={26} className={ready ? "relative text-white" : "relative text-white/45"} />
        {!ready && cd !== undefined && cd > 0 && <div className="absolute inset-0 grid place-items-center text-lg font-black text-white drop-shadow">{Math.ceil(cd)}</div>}
        {charge !== undefined && !ready && <div className="absolute inset-0 grid place-items-center text-sm font-black text-white drop-shadow">{Math.floor(charge * 100)}%</div>}
      </div>
      <div className="absolute -top-2 left-1/2 -translate-x-1/2 rounded bg-black px-1.5 text-[10px] font-black ring-1 ring-white/40">{k}</div>
    </div>
  );
}

function Hud({ h, game, settings, setSettings, onExit, started, onStart }: {
  h: HudState; game: Game; settings: Settings; setSettings: (s: Settings) => void; onExit: () => void; started: boolean; onStart: () => void;
}) {
  const L = LEGENDS[h.legend];
  const [tab, setTab] = useState(false);
  useEffect(() => {
    const d = (e: KeyboardEvent) => { if (e.code === "Tab") { setTab(true); e.preventDefault(); } };
    const u = (e: KeyboardEvent) => { if (e.code === "Tab") setTab(false); };
    window.addEventListener("keydown", d);
    window.addEventListener("keyup", u);
    return () => { window.removeEventListener("keydown", d); window.removeEventListener("keyup", u); };
  }, []);

  const hpPct = (h.hp / h.maxHp) * 100;
  const hpColor = hpPct > 60 ? "#f4f7ff" : hpPct > 30 ? "#ffc93a" : "#ff4a3a";
  const segs = Math.max(1, Math.ceil(h.maxSh / 25));
  const lowHp = hpPct < 30 && h.alive;
  const ammoLow = h.ammo <= Math.ceil(h.mag * 0.25);
  const gap = h.cross;

  const apply = (s: Settings) => { setSettings(s); saveSettings(s); game.setSettings(s.sens, s.fov, s.volume); };

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden text-white" style={{ fontFamily: "'Bahnschrift','Segoe UI','Arial Narrow',Arial,sans-serif" }}>
      {/* vignettes */}
      {lowHp && <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at center, transparent 45%, rgba(255,0,0,0.38) 100%)", animation: "lowhp 1.2s ease-in-out infinite" }} />}
      {h.phase && <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at center, rgba(138,76,255,0.15) 20%, rgba(80,20,160,0.65) 100%)", backdropFilter: "hue-rotate(40deg) saturate(1.5)" }} />}
      {h.cloak && <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 120px rgba(225,75,255,0.35)" }} />}
      {h.alert && (
        <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 90px rgba(225,75,255,0.55)", animation: "alertPulse 0.5s ease-in-out infinite" }}>
          <div className="absolute left-1/2 top-[18%] -translate-x-1/2 rounded bg-fuchsia-500/80 px-3 py-0.5 text-xs font-black uppercase tracking-[0.3em]">⚠ Te tienen en la mira</div>
        </div>
      )}
      {h.statuses.some((s) => s.name === "SOBRECARGA") && <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 80px rgba(53,230,255,0.28)" }} />}

      {/* scope */}
      {h.scoped && (
        <div className="absolute inset-0 bg-black" style={{ WebkitMaskImage: `radial-gradient(circle at center, transparent ${h.sniper ? 36 : 40}vh, #000 ${h.sniper ? 36.4 : 40.4}vh)`, maskImage: `radial-gradient(circle at center, transparent ${h.sniper ? 36 : 40}vh, #000 ${h.sniper ? 36.4 : 40.4}vh)` }} />
      )}
      {h.scoped && (
        <>
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ width: `${h.sniper ? 72 : 80}vh`, height: `${h.sniper ? 72 : 80}vh`, boxShadow: "inset 0 0 60px rgba(0,0,0,0.8)", border: "2px solid rgba(0,0,0,0.8)" }} />
          <div className="absolute left-1/2 top-1/2 h-[72vh] w-px -translate-x-1/2 -translate-y-1/2 bg-black/80" style={{ height: `${h.sniper ? 72 : 80}vh` }} />
          <div className="absolute left-1/2 top-1/2 h-px -translate-x-1/2 -translate-y-1/2 bg-black/80" style={{ width: `${h.sniper ? 72 : 80}vh` }} />
          <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
          <div className="absolute left-1/2 top-[84%] -translate-x-1/2 text-xs font-black tracking-widest text-white/70">{h.scopeZoom.toFixed(1)}x</div>
        </>
      )}

      {/* crosshair */}
      {h.alive && !h.scoped && (
        <div className="absolute left-1/2 top-1/2" style={{ opacity: 1 - h.ads * 0.35 }}>
          {[0, 1, 2, 3].map((i) => {
            const horiz = i % 2 === 0;
            const sign = i < 2 ? -1 : 1;
            const len = 9;
            return (
              <div key={i} className="absolute bg-white transition-all duration-75"
                style={{ width: horiz ? len : 2, height: horiz ? 2 : len, boxShadow: "0 0 3px rgba(0,0,0,0.9)",
                  left: horiz ? (sign < 0 ? -gap - len : gap) : -1, top: horiz ? -1 : (sign < 0 ? -gap - len : gap) }} />
            );
          })}
          <div className="absolute -left-[1.5px] -top-[1.5px] h-[3px] w-[3px] rounded-full bg-white" style={{ boxShadow: "0 0 3px #000" }} />
        </div>
      )}
      {h.alive && h.scoped && null}

      {/* hit marker */}
      {h.hit.seq > 0 && (
        <div key={h.hit.seq} className="absolute left-1/2 top-1/2" style={{ animation: "hitm 0.28s ease-out forwards" }}>
          {[45, 135, 225, 315].map((a) => (
            <div key={a} className="absolute" style={{ width: h.hit.kind === "kill" ? 16 : 11, height: 3, left: 0, top: -1.5, transformOrigin: "0 50%", transform: `rotate(${a}deg) translateX(${h.hit.kind === "kill" ? 11 : 8}px)`, background: h.hit.kind === "kill" ? "#ff3a2a" : h.hit.kind === "head" ? "#ffd23a" : h.hit.kind === "shield" ? "#58b8ff" : "#fff", boxShadow: "0 0 4px #000" }} />
          ))}
        </div>
      )}

      {/* damage numbers */}
      {h.dmg.map((d) => (
        <div key={d.id} className="absolute text-lg font-black" style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, color: d.head ? "#ffd23a" : "#fff", fontSize: d.head ? 24 : 18, textShadow: "0 0 4px #000, 0 2px 0 #000", animation: "dmgfloat 0.9s ease-out forwards" }}>
          {d.amt}
        </div>
      ))}

      {/* damage indicators */}
      {h.ind.map((i) => (
        <div key={i.id} className="absolute left-1/2 top-1/2 h-0 w-0" style={{ transform: `rotate(${i.ang}rad)`, animation: "indfade 1.6s ease-out forwards" }}>
          <div className="absolute -left-24 h-10 w-48 rounded-[100%] border-t-[6px] border-red-500" style={{ top: -190, filter: "drop-shadow(0 0 8px rgba(255,0,0,0.9))" }} />
        </div>
      ))}

      {/* minimap */}
      <div className="absolute left-5 top-5">
        <div className="relative h-[190px] w-[190px] rounded-full" style={{ boxShadow: `0 0 0 3px ${L.css}88, 0 0 30px rgba(0,0,0,0.6)` }}>
          <canvas ref={(c) => game.attachMinimap(c)} width={190} height={190} className="rounded-full" />
        </div>
        {h.mode === "tdm" && (
          <div className="mt-3 w-[190px] space-y-1">
            {h.roster.map((r, i) => (
              <div key={i} className="flex items-center gap-2 rounded bg-black/55 px-2 py-1 backdrop-blur" style={{ opacity: r.alive ? 1 : 0.4 }}>
                <div className="h-5 w-1 rounded" style={{ background: LEGENDS[r.legend].css }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-black uppercase leading-none">{r.name}{r.self ? " ·" : ""}</div>
                  <div className="mt-0.5 h-1 overflow-hidden rounded bg-white/15"><div className="h-full" style={{ width: `${(r.hp / r.max) * 100}%`, background: "#7fd0ff" }} /></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* score */}
      {h.mode === "tdm" && (
        <div className="absolute left-1/2 top-4 -translate-x-1/2 text-center">
          <div className="flex items-center gap-1 overflow-hidden rounded-lg border border-white/15 bg-black/55 backdrop-blur">
            <div className="flex items-center gap-2 bg-sky-500/25 px-5 py-1.5"><span className="text-[10px] font-black uppercase tracking-widest text-sky-300">Tu equipo</span><span className="text-3xl font-black tabular-nums">{h.score[0]}</span></div>
            <div className="px-3 text-center"><div className="text-sm font-black tabular-nums">{fmtTime(h.timeLeft)}</div><div className="text-[9px] uppercase tracking-widest text-white/40">a {h.target}</div></div>
            <div className="flex items-center gap-2 bg-red-500/25 px-5 py-1.5"><span className="text-3xl font-black tabular-nums">{h.score[1]}</span><span className="text-[10px] font-black uppercase tracking-widest text-red-300">Enemigos</span></div>
          </div>
        </div>
      )}

      {/* feed */}
      <div className="absolute right-5 top-5 flex w-[320px] flex-col items-end gap-1">
        {h.feed.map((f) => (
          <div key={f.id} className="rounded bg-black/60 px-3 py-1 text-[13px] font-extrabold uppercase tracking-wide backdrop-blur" style={{ color: f.color, animation: "feedin 0.25s ease-out, feedout 0.5s ease-in 5.4s forwards", borderRight: `3px solid ${f.color}` }}>{f.text}</div>
        ))}
      </div>

      {/* practice panel */}
      {h.mode === "practice" && (
        <div className="absolute right-5 top-[220px] w-[250px] rounded-xl border border-white/10 bg-black/55 p-3 text-xs backdrop-blur">
          <div className="mb-2 text-[10px] font-black uppercase tracking-[0.3em] text-white/50">Medidor de daño</div>
          <div className="flex items-end justify-between">
            <div><div className="text-3xl font-black tabular-nums" style={{ color: L.cssAccent }}>{Math.round(h.dps.dps)}</div><div className="text-[10px] uppercase tracking-widest text-white/40">DPS (5s)</div></div>
            <div className="text-right"><div className="text-lg font-black tabular-nums">{Math.round(h.dps.total)}</div><div className="text-[10px] uppercase tracking-widest text-white/40">Total</div></div>
          </div>
          <div className="my-2 h-px bg-white/10" />
          <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[11px] text-white/70">
            <b className="text-white">F</b><span>Equipar arma del pedestal</span>
            <b className="text-white">G</b><span>Invocar bot rival</span>
            <b className="text-white">K</b><span>Eliminar bots</span>
            <b className="text-white">J</b><span>Reiniciar habilidades</span>
          </div>
        </div>
      )}

      {/* status effects */}
      <div className="absolute bottom-[130px] left-6 flex flex-col gap-1">
        {h.statuses.map((s) => (
          <div key={s.name} className="flex items-center gap-2 rounded bg-black/60 px-2 py-0.5 text-[11px] font-black uppercase tracking-widest backdrop-blur" style={{ borderLeft: `3px solid ${s.color}`, color: s.color }}>
            {s.name} <span className="text-white/70">{s.t.toFixed(1)}s</span>
          </div>
        ))}
      </div>

      {/* health / shield */}
      <div className="absolute bottom-6 left-6 w-[360px]">
        <div className="flex items-end gap-3">
          <div className="relative grid h-[72px] w-[72px] shrink-0 place-items-center overflow-hidden rounded-xl border-2 text-3xl font-black italic" style={{ borderColor: L.css, background: `linear-gradient(150deg, ${L.css}, ${L.css2})`, boxShadow: `0 0 20px ${L.css}66` }}>
            <span className="drop-shadow">{L.name[0]}</span>
            <div className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[9px] font-black tracking-widest">{L.name}</div>
          </div>
          <div className="flex-1">
            <div className="mb-1 flex gap-1">
              {Array.from({ length: segs }).map((_, i) => {
                const fill = Math.min(1, Math.max(0, (h.sh - i * 25) / 25));
                return <div key={i} className="h-2.5 flex-1 overflow-hidden rounded-sm bg-black/60 ring-1 ring-white/20" style={{ transform: "skewX(-20deg)" }}><div className="h-full" style={{ width: `${fill * 100}%`, background: "linear-gradient(90deg,#3b9cff,#8fd4ff)", boxShadow: "0 0 8px #3b9cff" }} /></div>;
              })}
            </div>
            <div className="h-4 overflow-hidden rounded-sm bg-black/60 ring-1 ring-white/20" style={{ transform: "skewX(-20deg)" }}>
              <div className="h-full transition-all duration-150" style={{ width: `${hpPct}%`, background: hpColor, boxShadow: `0 0 10px ${hpColor}` }} />
            </div>
            <div className="mt-1 flex items-center gap-2 text-sm font-black tabular-nums">
              <Heart size={14} fill={hpColor} color={hpColor} /> {Math.ceil(h.hp)}
              <span className="text-[#8fd4ff]">⬡ {Math.ceil(h.sh)}</span>
              <span className="ml-auto flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-white/60">
                <kbd className="rounded bg-white/20 px-1 text-white">H</kbd>{h.healing > 0 ? `Curando ${Math.round(h.healing * 100)}%` : h.healReady ? "Kit listo" : `Kit ${Math.ceil(h.healCd)}s`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* weapon + abilities */}
      <div className="absolute bottom-6 right-6 flex flex-col items-end gap-4">
        <div className="flex items-center gap-3">
          <AbilityBox k="Q" icon={L.q.icon} cd={h.q.cd} max={h.q.max} color={L.css} ready={h.q.cd <= 0} />
          <AbilityBox k="E" icon={L.e.icon} cd={h.e.cd} max={h.e.max} color={L.css} ready={h.e.cd <= 0} />
          <AbilityBox k="X" icon={L.x.icon} charge={h.x.charge} color={L.cssAccent} ready={h.x.charge >= 1} />
        </div>
        <div className="flex items-end gap-4">
          <div className="flex flex-col items-end gap-1">
            {h.weapons.map((w, i) => (
              <div key={i} className="flex items-center gap-2 rounded px-3 py-1 text-xs font-black uppercase tracking-wider backdrop-blur" style={{ background: i === h.wIdx ? `${L.css}55` : "rgba(0,0,0,0.5)", border: `1px solid ${i === h.wIdx ? L.css : "rgba(255,255,255,0.15)"}`, opacity: i === h.wIdx ? 1 : 0.6 }}>
                <span className="text-white/60">{i + 1}</span>{w.name}
              </div>
            ))}
          </div>
          <div className="text-right">
            <div className="text-[11px] font-black uppercase tracking-[0.3em] text-white/60">{h.wName}</div>
            <div className="flex items-baseline justify-end gap-2 leading-none">
              <span className="text-7xl font-black tabular-nums italic" style={{ color: ammoLow ? "#ff5a3a" : "#fff", textShadow: "0 0 18px rgba(0,0,0,0.6)", animation: ammoLow && h.ammo > 0 ? "lowhp 0.6s infinite" : undefined }}>{h.ammo}</span>
              <span className="text-2xl font-black text-white/40">/ {h.mag}</span>
            </div>
            <div className="mt-1 h-1 w-44 overflow-hidden rounded bg-white/15"><div className="h-full" style={{ width: `${h.reloading ? h.reloadP * 100 : 0}%`, background: L.cssAccent }} /></div>
            <div className="h-4 text-[10px] font-black uppercase tracking-widest" style={{ color: h.ammo === 0 ? "#ff5a3a" : L.cssAccent }}>{h.reloading ? "Recargando…" : h.ammo === 0 ? "Sin munición — R" : ""}</div>
          </div>
        </div>
      </div>

      {/* prompt */}
      {h.prompt && (
        <div className="absolute left-1/2 top-[62%] -translate-x-1/2 rounded-lg border border-white/20 bg-black/70 px-5 py-2 text-lg font-black uppercase tracking-wider backdrop-blur" style={{ color: L.cssAccent }}>{h.prompt}</div>
      )}

      {/* banner */}
      {h.banner && (
        <div key={h.banner.id} className="absolute left-1/2 top-[22%] -translate-x-1/2 text-center" style={{ animation: h.ended ? undefined : "banner 4s ease-out forwards" }}>
          <div className="text-6xl font-black italic uppercase tracking-tight" style={{ textShadow: `0 0 30px ${L.css}` }}>{h.banner.text}</div>
          <div className="mt-1 text-sm font-bold uppercase tracking-[0.35em] text-white/70">{h.banner.sub}</div>
        </div>
      )}

      {/* dead */}
      {!h.alive && !h.ended && (
        <div className="absolute inset-0 grid place-items-center bg-gradient-to-b from-red-950/30 to-black/70">
          <div className="text-center">
            <Skull size={52} className="mx-auto mb-2 text-red-400" />
            <div className="text-6xl font-black italic uppercase tracking-tight text-red-300">Eliminado</div>
            {h.killer && <div className="mt-2 text-lg font-bold uppercase tracking-widest text-white/80">por {h.killer}</div>}
            <div className="mt-4 text-sm font-bold uppercase tracking-[0.3em] text-white/60">Reaparece en {Math.ceil(h.respawn)}s</div>
          </div>
        </div>
      )}

      {/* scoreboard */}
      {tab && h.mode === "tdm" && (
        <div className="absolute left-1/2 top-1/2 w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/15 bg-black/80 p-5 backdrop-blur-xl">
          <div className="mb-3 text-center text-sm font-black uppercase tracking-[0.4em] text-white/60">Marcador</div>
          {[0, 1].map((team) => (
            <div key={team} className="mb-3">
              <div className="mb-1 flex justify-between text-xs font-black uppercase tracking-widest" style={{ color: team === 0 ? "#7fd0ff" : "#ff8a7a" }}><span>{team === 0 ? "Tu equipo" : "Enemigos"}</span><span>{h.score[team]}</span></div>
              {h.board.filter((b) => b.team === team).map((b, i) => (
                <div key={i} className="flex items-center gap-3 rounded px-3 py-1.5 text-sm font-bold" style={{ background: b.self ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)" }}>
                  <div className="h-5 w-1.5 rounded" style={{ background: LEGENDS[b.legend].css }} />
                  <span className="flex-1 uppercase">{b.name} <span className="text-white/40">· {LEGENDS[b.legend].name}</span></span>
                  <span className="w-16 text-right tabular-nums">{b.kills} K</span>
                  <span className="w-16 text-right tabular-nums text-white/50">{b.deaths} D</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* pause / start */}
      {h.paused && !h.ended && (
        <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/65 backdrop-blur-sm">
          <div className="w-[480px] rounded-2xl border border-white/15 bg-[#0b0d16]/95 p-7 shadow-2xl" style={{ boxShadow: `0 0 60px ${L.css}33` }}>
            <div className="mb-1 text-center text-4xl font-black italic uppercase tracking-tight">{started ? "Pausa" : L.name}</div>
            <div className="mb-5 text-center text-xs uppercase tracking-[0.35em] text-white/50">{started ? "Partida en pausa" : "Listo para el combate"}</div>
            <button onClick={() => { onStart(); }} className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-lg font-black uppercase italic tracking-wider text-black transition hover:brightness-110" style={{ background: `linear-gradient(100deg, ${L.css}, ${L.cssAccent})` }}>
              <Play size={20} fill="currentColor" /> {started ? "Continuar" : "Haz clic para jugar"}
            </button>
            <div className="space-y-3 rounded-xl bg-white/[0.04] p-4 text-xs">
              {([["sens", "Sensibilidad", 0.2, 3, 0.05], ["fov", "Campo de visión", 80, 120, 1], ["volume", "Volumen", 0, 1, 0.05]] as const).map(([k, label, min, max, step]) => (
                <label key={k} className="block">
                  <div className="mb-1 flex justify-between font-bold uppercase tracking-widest text-white/60"><span>{label}</span><span style={{ color: L.cssAccent }}>{settings[k].toFixed(k === "fov" ? 0 : 2)}</span></div>
                  <input type="range" min={min} max={max} step={step} value={settings[k]} onChange={(e) => apply({ ...settings, [k]: parseFloat(e.target.value) })} className="w-full" style={{ accentColor: L.css }} />
                </label>
              ))}
            </div>
            <div className="mt-3 text-center text-[11px] leading-relaxed text-white/45">WASD moverse · Shift correr · C deslizar · Clic izq. disparar · Clic der. apuntar<br />Q / E habilidades · X definitiva · R recargar · H curarse · 1/2 armas · Flechas: mirar con teclado</div>
            <button onClick={onExit} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 py-2 text-xs font-black uppercase tracking-widest text-white/70 transition hover:bg-white/10"><LogOut size={14} /> Salir al lobby</button>
          </div>
        </div>
      )}

      {/* end */}
      {h.ended && (
        <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/75 backdrop-blur-sm">
          <div className="w-[460px] rounded-2xl border bg-[#0b0d16]/95 p-8 text-center" style={{ borderColor: h.ended.win ? "#ffd23a" : "#ff5a4a" }}>
            <div className="text-7xl font-black italic uppercase tracking-tight" style={{ color: h.ended.win ? "#ffd23a" : "#ff6a5a", textShadow: `0 0 40px ${h.ended.win ? "#ffd23a" : "#ff3a2a"}` }}>{h.ended.win ? "Victoria" : "Derrota"}</div>
            <div className="mt-2 text-3xl font-black tabular-nums">{h.ended.score[0]} — {h.ended.score[1]}</div>
            <div className="mt-4 flex justify-center gap-8 text-sm font-bold uppercase tracking-widest text-white/70">
              <div><div className="text-3xl font-black text-white">{h.ended.kills}</div>Eliminaciones</div>
              <div><div className="text-3xl font-black text-white">{h.ended.deaths}</div>Muertes</div>
            </div>
            <button onClick={onExit} className="mt-6 inline-flex items-center gap-2 rounded-xl px-8 py-3 text-lg font-black uppercase italic tracking-wider text-black" style={{ background: `linear-gradient(100deg, ${L.css}, ${L.cssAccent})` }}><RotateCcw size={18} /> Volver al lobby</button>
          </div>
        </div>
      )}
      <div className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[9px] font-bold tracking-widest text-white/25">{h.fps} FPS</div>
    </div>
  );
}

export default function GameView({ opts, settings: initSettings, onExit }: { opts: GameOpts; settings: Settings; onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [settings, setSettings] = useState(initSettings);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const g = new Game(canvasRef.current!, opts);
    g.paused = true;
    g.onHud = setHud;
    gameRef.current = g;
    g.start();
    return () => { g.dispose(); gameRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = () => { setStarted(true); gameRef.current?.resume(); };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black" onClick={() => { if (started && gameRef.current && !gameRef.current.locked && !gameRef.current.paused) gameRef.current.requestLock(); }}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {hud && gameRef.current && <Hud h={hud} game={gameRef.current} settings={settings} setSettings={setSettings} onExit={onExit} started={started} onStart={start} />}
    </div>
  );
}
