
import type { EvolutionaryState, RegimeName } from "../workers/dnaWorker";

interface Props {
  data: EvolutionaryState;
}

const REGIME_META: Record<RegimeName, {
  label: string; desc: string;
  color: string; bgColor: string; borderColor: string; ring: string;
}> = {
  A: { label: "Compression Squeeze", desc: "BBW(10,EMA) < 0.6 · RSI 42–58 · 15-tick lock",
    color: "text-amber-300", bgColor: "bg-amber-500/15", borderColor: "border-amber-500/40", ring: "bg-amber-400" },
  B: { label: "Sliding Trend", desc: "ADX > 20 · Strain < 0.5 · Bands sliding · 15-tick lock",
    color: "text-cyan-300", bgColor: "bg-cyan-500/15", borderColor: "border-cyan-500/40", ring: "bg-cyan-400" },
  C: { label: "Mean Reversion Snap", desc: "Strain > 2 · RSI > 70 or < 30 · 2-tick hold",
    color: "text-rose-300", bgColor: "bg-rose-500/15", borderColor: "border-rose-500/40", ring: "bg-rose-400" },
  D: { label: "Brownian Noise", desc: "Default fallback · Persistence ratio < 45%",
    color: "text-gray-400", bgColor: "bg-white/5", borderColor: "border-white/10", ring: "bg-gray-500" },
};

function MiniBar({ value, max, color, decimals = 2 }: { value: number; max: number; color: string; decimals?: number }) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[10px] font-mono text-gray-300 w-10 text-right">{value.toFixed(decimals)}</span>
    </div>
  );
}

export function RegimeStateMachinePanel({ data }: Props) {
  const { activeRegime, regimeDuration, persistenceRatio, physicsMetrics, entryGate } = data;
  const meta = REGIME_META[activeRegime];
  const { rsi, adx, bbw, strain, ema50, stdDev20 } = physicsMetrics;

  const rsiColor = rsi > 70 ? "bg-rose-400" : rsi < 30 ? "bg-emerald-400" : "bg-cyan-400";
  const adxColor = adx > 20 ? "bg-cyan-400" : "bg-gray-400";
  const bbwColor = bbw < 0.6 ? "bg-amber-400" : bbw > 0.80 ? "bg-rose-400" : "bg-gray-400";
  const strainColor = strain > 2.0 ? "bg-rose-500" : strain > 1.0 ? "bg-orange-400" : "bg-emerald-400";

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-bold text-cyan-400 tracking-wider uppercase">Regime State Machine</h3>
          <p className="text-[10px] text-gray-500 mt-0.5">4-Regime · Hysteresis-locked · Meso-window 50 ticks</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-[10px] rounded px-2 py-0.5 font-bold border ${
            entryGate
              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
              : "bg-rose-500/15 text-rose-400 border-rose-500/30"
          }`}>
            ENTRY GATE {entryGate ? "OPEN ✓" : "CLOSED ✗"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Active Regime Card */}
        <div className={`rounded-xl border ${meta.borderColor} ${meta.bgColor} p-4`}>
          <div className="flex items-start justify-between mb-3">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center border ${meta.borderColor} bg-black/20`}>
                <span className={`text-2xl font-black ${meta.color}`}>{activeRegime}</span>
              </div>
              <div>
                <div className={`text-sm font-bold ${meta.color}`}>{meta.label}</div>
                <div className="text-[10px] text-gray-500 mt-0.5">{meta.desc}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-2">
            <div className="rounded-lg bg-black/20 p-2 text-center">
              <div className="text-[10px] text-gray-500 uppercase">Duration</div>
              <div className="text-lg font-black font-mono text-white">{regimeDuration}<span className="text-xs text-gray-500 ml-0.5">t</span></div>
            </div>
            <div className="rounded-lg bg-black/20 p-2 text-center">
              <div className="text-[10px] text-gray-500 uppercase">Persistence</div>
              <div className={`text-lg font-black font-mono ${persistenceRatio >= 45 ? "text-emerald-400" : "text-rose-400"}`}>
                {persistenceRatio.toFixed(1)}<span className="text-xs ml-0.5">%</span>
              </div>
            </div>
          </div>

          {persistenceRatio < 45 && (
            <div className="mt-2 text-[10px] text-rose-400 bg-rose-500/10 rounded px-2 py-1 border border-rose-500/20">
              ⚠ Persistence &lt; 45% — forced Regime D override
            </div>
          )}
        </div>

        {/* Physics Metrics */}
        <div className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-3">
          <div className="text-[10px] text-gray-500 font-semibold uppercase tracking-widest mb-2">Physics Metrics</div>

          <div>
            <div className="flex justify-between text-[10px] mb-1">
              <span className="text-gray-400">RSI(14)</span>
              <span className={rsi > 70 ? "text-rose-400" : rsi < 30 ? "text-emerald-400" : "text-gray-300"}>
                {rsi > 70 ? "Overbought" : rsi < 30 ? "Oversold" : "Neutral"}
              </span>
            </div>
            <MiniBar value={rsi} max={100} color={rsiColor} />
          </div>

          <div>
            <div className="flex justify-between text-[10px] mb-1">
              <span className="text-gray-400">ADX(14)</span>
              <span className={adx > 20 ? "text-cyan-400" : "text-gray-400"}>
                {adx > 20 ? "Trending" : "Weak"}
              </span>
            </div>
            <MiniBar value={adx} max={60} color={adxColor} />
          </div>

          <div>
            <div className="flex justify-between text-[10px] mb-1">
              <span className="text-gray-400">BBW(10,EMA)</span>
              <span className={bbw < 0.6 ? "text-amber-400" : bbw > 0.80 ? "text-rose-400" : "text-gray-400"}>
                {bbw < 0.6 ? "Squeeze" : bbw > 0.80 ? "Expanding" : "Normal"}
              </span>
            </div>
            <MiniBar value={bbw} max={2} decimals={3} color={bbwColor} />
          </div>

          <div>
            <div className="flex justify-between text-[10px] mb-1">
              <span className="text-gray-400">Strain</span>
              <span className={strain > 2.0 ? "text-rose-400" : strain > 1.0 ? "text-orange-400" : "text-emerald-400"}>
                {strain > 2.0 ? "Exhausted" : strain > 1.0 ? "Stretched" : "Normal"}
              </span>
            </div>
            <MiniBar value={strain} max={4} color={strainColor} />
          </div>

          <div className="pt-2 border-t border-white/8 flex gap-4 text-[10px]">
            <span className="text-gray-500">EMA50 <span className="text-gray-300 font-mono">{ema50.toFixed(3)}</span></span>
            <span className="text-gray-500">σ20 <span className="text-gray-300 font-mono">{stdDev20.toFixed(4)}</span></span>
          </div>
        </div>
      </div>

      {/* Regime legend */}
      <div className="mt-3 pt-3 border-t border-white/8 flex flex-wrap gap-3 text-[10px]">
        {(["A","B","C","D"] as RegimeName[]).map(r => (
          <span key={r} className={`flex items-center gap-1.5 ${r === activeRegime ? "opacity-100" : "opacity-40"}`}>
            <span className={`w-2 h-2 rounded-full ${REGIME_META[r].ring}`} />
            <span className={REGIME_META[r].color}>Regime {r} — {REGIME_META[r].label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
