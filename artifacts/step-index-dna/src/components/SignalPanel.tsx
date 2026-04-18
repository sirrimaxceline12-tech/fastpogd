
import type { MasterConfidence } from "../workers/dnaWorker";

interface Props {
  confidence: MasterConfidence;
}

const SIGNAL_CONFIG = {
  STRONG_ENTRY: {
    label: "STRONG ENTRY",
    bg: "bg-emerald-500/20",
    border: "border-emerald-500/60",
    text: "text-emerald-300",
    glow: "shadow-[0_0_30px_rgba(52,211,153,0.35)]",
    pulse: true,
    icon: "▲",
  },
  EXIT: {
    label: "EXIT / STAY OUT",
    bg: "bg-rose-500/20",
    border: "border-rose-500/60",
    text: "text-rose-300",
    glow: "shadow-[0_0_30px_rgba(244,63,94,0.35)]",
    pulse: false,
    icon: "✕",
  },
  NO_TRADE: {
    label: "NO TRADE",
    bg: "bg-amber-500/20",
    border: "border-amber-500/60",
    text: "text-amber-300",
    glow: "shadow-[0_0_20px_rgba(245,158,11,0.25)]",
    pulse: false,
    icon: "⚠",
  },
  HOLD: {
    label: "HOLD",
    bg: "bg-slate-500/20",
    border: "border-slate-500/40",
    text: "text-slate-300",
    glow: "",
    pulse: false,
    icon: "◦",
  },
};

export function SignalPanel({ confidence }: Props) {
  const cfg = SIGNAL_CONFIG[confidence.signal];
  const mcsPercent = Math.min(100, Math.max(0, confidence.mcs));

  const mcsColor =
    mcsPercent > 75
      ? "text-emerald-400"
      : mcsPercent > 50
      ? "text-yellow-400"
      : "text-rose-400";

  const mcsBarColor =
    mcsPercent > 75
      ? "bg-emerald-400"
      : mcsPercent > 50
      ? "bg-yellow-400"
      : "bg-rose-500";

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      <h3 className="text-sm font-semibold text-cyan-400 tracking-wider uppercase mb-3">
        Signal Protocol
      </h3>

      <div
        className={`rounded-xl border ${cfg.border} ${cfg.bg} ${cfg.glow} p-4 mb-4 text-center transition-all duration-300`}
        data-testid="signal-display"
      >
        <div className={`text-3xl font-black tracking-widest ${cfg.text} ${cfg.pulse ? "animate-pulse" : ""}`}>
          {cfg.icon} {cfg.label}
        </div>
        <div className="text-xs text-gray-400 mt-1">
          {confidence.signal === "STRONG_ENTRY" && "MCS threshold met — optimal entry conditions"}
          {confidence.signal === "EXIT" && "Price at avoid digit — stand aside"}
          {confidence.signal === "NO_TRADE" && "Regime stability < 30% — random chop detected"}
          {confidence.signal === "HOLD" && "Conditions not yet met for a directional signal"}
        </div>
      </div>

      <div className="mb-4">
        <div className="flex justify-between items-center mb-1.5">
          <span className="text-xs text-gray-400">Master Confidence Score (MCS)</span>
          <span className={`text-lg font-black font-mono ${mcsColor}`}>
            {mcsPercent.toFixed(1)}%
          </span>
        </div>
        <div className="h-3 rounded-full bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full ${mcsBarColor} transition-all duration-700`}
            style={{ width: `${mcsPercent}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="rounded-lg bg-white/5 border border-white/8 p-2.5 text-center">
          <div className="text-gray-400 mb-0.5">Markov Edge</div>
          <div className="text-blue-300 font-bold font-mono text-sm">
            {(confidence.markovEdge * 100).toFixed(0)}%
          </div>
          <div className="text-gray-500 text-[10px]">×0.4 weight</div>
        </div>
        <div className="rounded-lg bg-white/5 border border-white/8 p-2.5 text-center">
          <div className="text-gray-400 mb-0.5">Strain Ratio</div>
          <div className="text-purple-300 font-bold font-mono text-sm">
            {(confidence.strainRatio * 100).toFixed(0)}%
          </div>
          <div className="text-gray-500 text-[10px]">×0.3 weight</div>
        </div>
        <div className="rounded-lg bg-white/5 border border-white/8 p-2.5 text-center">
          <div className="text-gray-400 mb-0.5">Entropy Bias</div>
          <div className="text-cyan-300 font-bold font-mono text-sm">
            {(confidence.entropyBias * 100).toFixed(0)}%
          </div>
          <div className="text-gray-500 text-[10px]">×0.3 weight</div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div className="text-center rounded bg-white/5 border border-white/8 p-2">
          <div className="text-gray-400">Price Digit</div>
          <div className="text-white font-mono font-bold text-base">
            {confidence.currentPriceDigit}
          </div>
        </div>
        <div className="text-center rounded bg-emerald-500/10 border border-emerald-500/20 p-2">
          <div className="text-emerald-400">Anchor</div>
          <div className="text-white font-mono font-bold text-base">
            {confidence.anchorDigit !== null ? confidence.anchorDigit : "—"}
          </div>
        </div>
        <div className="text-center rounded bg-rose-500/10 border border-rose-500/20 p-2">
          <div className="text-rose-400">Avoid</div>
          <div className="text-white font-mono font-bold text-base">
            {confidence.avoidDigit !== null ? confidence.avoidDigit : "—"}
          </div>
        </div>
      </div>
    </div>
  );
}
