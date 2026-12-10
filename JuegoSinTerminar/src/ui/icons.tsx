import { Wind, ChevronsUp, Gauge, ShieldPlus, BrickWall, Cctv, Copy, Ghost, Layers, Radar, Bomb, ScanEye, Flame, Waves, Rocket, HeartPulse, Orbit, Sparkles, Zap } from "lucide-react";
import type { ComponentType } from "react";

const MAP: Record<string, ComponentType<{ size?: number; className?: string; strokeWidth?: number }>> = {
  Wind, ChevronsUp, Gauge, ShieldPlus, BrickWall, Cctv, Copy, Ghost, Layers, Radar, Bomb, ScanEye, Flame, Waves, Rocket, HeartPulse, Orbit, Sparkles,
};

export function AbilityIcon({ name, size = 22, className = "" }: { name: string; size?: number; className?: string }) {
  const I = MAP[name] ?? Zap;
  return <I size={size} className={className} strokeWidth={2} />;
}
