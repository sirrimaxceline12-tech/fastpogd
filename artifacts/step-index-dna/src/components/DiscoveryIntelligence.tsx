
import type { DiscoveryIntelligence as DI, DiscoveryPattern, LiveSignal } from "../workers/dnaWorker";

interface Props {
  data: DI;
}

// ─── Live Signal Banner ───────────────────────────────────────────────────────

const STATE_META: Record<string, { label: string; color: string; bgColor: string; borderColor: string; desc: string }> = {
  signal:  { label: "SIGNAL DETECTED",    color: "text-yellow-300",  bgColor: "bg-yellow-500/15",  borderColor: "border-yellow-500/40",  desc: "Historical direction flagged — watching tick 5" },
  confirm: { label: "SERVER CONFIRMATION", color: "text-cyan-300",    bgColor: "bg-cyan-500/15",    borderColor: "border-cyan-500/40",    desc: "Current tick agrees — entry window opening" },
  entry:   { label: "⚡ ENTRY",            color: "text-emerald-300", bgColor: "bg-emerald-500/20", borderColor: "border-emerald-500/50", desc: "Bot fires 1-tick contract now" },
  result:  { label: "RESULT",             color: "text-violet-300",  bgColor: "bg-violet-500/15",  borderColor: "border-violet-500/40",  desc: "Logging outcome" },
};

function LiveSignalCard({ signal }: { signal: LiveSignal }) {
  if (signal.cancelled) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3 mb-4 flex items-center gap-3">
        <div className="w-2 h-2 rounded-full bg-rose-400 shrink-0" />
        <div className="min-w-0">
          <div className="text-xs font-bold text-rose-400 uppercase tracking-wider">Signal Cancelled</div>
          <div className="text-[11px] text-rose-400/70 mt-0.5 font-mono">
            {signal.key} · {signal.cancelReason}
          </div>
        </div>
      </div>
    );
  }

  const meta = STATE_META[signal.state];
  const dirColor = signal.direction === "UP" ? "text-emerald-400" : "text-rose-400";
  const dirArrow = signal.direction === "UP" ? "▲ UP" : "▼ DOWN";

  return (
    <div className={`rounded-xl border ${meta.borderColor} ${meta.bgColor} p-3 mb-4`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${signal.state === "entry" ? "bg-emerald-400 animate-pulse" : "bg-cyan-400"} shrink-0`} />
          <span className={`text-xs font-black tracking-widest ${meta.color}`}>{meta.label}</span>
        </div>
        <span className={`text-sm font-black font-mono ${dirColor}`}>{dirArrow}</span>
      </div>
      <div className="flex items-center gap-4 text-[11px]">
        <span className="text-gray-400 font-mono">
          <span className="text-gray-500">Pattern: </span>
          <span className="text-white font-bold">{signal.key}</span>
          <span className="text-gray-500 ml-1">·</span>
          <span className="text-gray-500 ml-1">Discovery-{signal.phase}</span>
        </span>
        <span className="text-gray-500">{signal.confidence.toFixed(0)}% conf</span>
        <span className="text-gray-500">Avg {signal.avgContinuation.toFixed(1)} ticks</span>
      </div>
      <div className="mt-1 text-[10px] text-gray-500">{meta.desc}</div>
    </div>
  );
}

// ─── Continuation Heatmap Bar ─────────────────────────────────────────────────

function HeatmapBar({ heatmap, phase }: { heatmap: DiscoveryPattern["heatmap"]; phase: 3 | 4 }) {
  const promoMin = 4; // both phases: 4+ ticks is "promotion zone"
  const promoMax = phase === 3 ? 7 : 8;

  return (
    <div className="mt-2">
      <div className="flex items-end gap-0.5 h-5">
        {heatmap.map((b) => {
          const inZone = b.ticks >= promoMin && b.ticks <= promoMax;
          const color = b.pct === 0
            ? "bg-white/5"
            : inZone
              ? "bg-emerald-400/80"
              : "bg-white/20";
          const height = `${Math.max(4, Math.round(b.pct / 100 * 20))}px`;
          return (
            <div
              key={b.ticks}
              className={`flex-1 rounded-sm ${color} transition-all`}
              style={{ height }}
              title={`${b.ticks}${b.ticks === 10 ? "+" : ""} ticks: ${b.pct.toFixed(0)}%`}
            />
          );
        })}
      </div>
      <div className="flex justify-between text-[9px] text-gray-600 mt-0.5 font-mono">
        <span>1</span>
        <span className="text-emerald-600">4–{promoMax}</span>
        <span>10+</span>
      </div>
    </div>
  );
}

// ─── Pattern Card ─────────────────────────────────────────────────────────────

function PatternCard({ p }: { p: DiscoveryPattern }) {
  const dirColor = p.direction === "UP" ? "text-emerald-400" : p.direction === "DOWN" ? "text-rose-400" : "text-gray-400";
  const dirArrow = p.direction === "UP" ? "▲" : p.direction === "DOWN" ? "▼" : "—";

  const confidenceBg =
    p.confidence >= 70 ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" :
    p.confidence >= 50 ? "bg-yellow-500/15 text-yellow-300 border-yellow-500/30" :
    "bg-white/5 text-gray-400 border-white/10";

  return (
    <div className={`rounded-lg border p-3 ${p.promoted ? "border-white/15 bg-white/4" : "border-white/8 bg-white/2"}`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="font-mono font-black text-white text-sm tracking-widest">{p.key}</span>
          <span className="text-[10px] rounded px-1.5 py-0.5 bg-violet-500/15 text-violet-400 border border-violet-500/25 font-semibold">
            D-{p.phase}
          </span>
          {p.promoted && (
            <span className="text-[10px] rounded px-1.5 py-0.5 bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 font-semibold">
              SIGNAL
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-sm font-bold ${dirColor}`}>{dirArrow}</span>
          <span className={`text-[10px] rounded px-1.5 py-0.5 border font-bold ${confidenceBg}`}>
            {p.confidence.toFixed(0)}%
          </span>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-2 mb-2">
        <div className="text-center">
          <div className="text-[10px] text-gray-500 uppercase">Freq</div>
          <div className="text-xs font-bold text-white font-mono">{p.frequency}×</div>
        </div>
        <div className="text-center">
          <div className="text-[10px] text-gray-500 uppercase">Avg Cont</div>
          <div className="text-xs font-bold text-cyan-400 font-mono">{p.avgContinuation.toFixed(1)}</div>
        </div>
        <div className="text-center">
          <div className="text-[10px] text-gray-500 uppercase">Last Seen</div>
          <div className="text-xs font-bold text-white font-mono">
            {p.lastSeenTicksAgo === 0 ? "now" : `${p.lastSeenTicksAgo}d ago`}
          </div>
        </div>
      </div>

      {/* Indicators at discovery */}
      <div className="flex items-center gap-3 text-[10px] mb-1">
        <span className="text-gray-500">RSI <span className={`font-mono ${p.avgRSI > 70 ? "text-rose-400" : p.avgRSI < 30 ? "text-emerald-400" : "text-gray-300"}`}>{p.avgRSI.toFixed(0)}</span></span>
        <span className="text-gray-500">ADX <span className={`font-mono ${p.avgADX > 25 ? "text-cyan-400" : "text-gray-400"}`}>{p.avgADX.toFixed(0)}</span></span>
        <span className="text-gray-500">DigitZ <span className={`font-mono ${Math.abs(p.avgDigitZ) > 2 ? "text-yellow-400" : "text-gray-400"}`}>{p.avgDigitZ.toFixed(2)}</span></span>
        {p.avgTicksBetween > 0 && (
          <span className="text-gray-500 ml-auto">every <span className="text-gray-300 font-mono">{Math.round(p.avgTicksBetween)}t</span></span>
        )}
      </div>

      {/* Continuation heatmap */}
      <HeatmapBar heatmap={p.heatmap} phase={p.phase} />
    </div>
  );
}

// ─── Main Panel ───────────────────────────────────────────────────────────────

export function DiscoveryIntelligencePanel({ data }: Props) {
  const { patterns3, patterns4, liveSignal, currentRSI, currentADX } = data;
  const allPatterns = [...patterns3, ...patterns4];
  const promoted = allPatterns.filter(p => p.promoted);

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      {/* Panel header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-bold text-cyan-400 tracking-wider uppercase">Discovery Intelligence</h3>
          <p className="text-[10px] text-gray-500 mt-0.5">Two-filter pattern detection · U/D sequence analysis</p>
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="text-gray-500">RSI <span className={`font-mono font-bold ${currentRSI > 70 ? "text-rose-400" : currentRSI < 30 ? "text-emerald-400" : "text-gray-300"}`}>{currentRSI.toFixed(0)}</span></span>
          <span className="text-gray-500">ADX <span className={`font-mono font-bold ${currentADX > 25 ? "text-cyan-400" : "text-gray-400"}`}>{currentADX.toFixed(0)}</span></span>
          <span className="rounded-full px-2 py-0.5 bg-white/8 text-gray-400 text-[10px]">
            {promoted.length} active signal{promoted.length !== 1 ? "s" : ""}
          </span>
        </div>
      </div>

      {/* Live signal */}
      {liveSignal && <LiveSignalCard signal={liveSignal} />}

      {/* Empty state */}
      {allPatterns.length === 0 && (
        <div className="text-center py-8 text-gray-600 text-sm">
          Needs 55+ ticks to build discovery patterns
        </div>
      )}

      {/* Pattern grid: promoted first, then rest */}
      {allPatterns.length > 0 && (
        <div className="space-y-4">
          {/* Promoted (signal-ready) patterns */}
          {promoted.length > 0 && (
            <div>
              <div className="text-[10px] text-emerald-400/70 font-semibold uppercase tracking-widest mb-2">
                Promoted Signals ({promoted.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {promoted.map(p => <PatternCard key={`${p.phase}-${p.key}`} p={p} />)}
              </div>
            </div>
          )}

          {/* All other patterns (discovery phase only) */}
          {allPatterns.filter(p => !p.promoted).length > 0 && (
            <div>
              <div className="text-[10px] text-gray-500 font-semibold uppercase tracking-widest mb-2">
                Discovery Phase ({allPatterns.filter(p=>!p.promoted).length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
                {allPatterns.filter(p => !p.promoted).slice(0, 8).map(p => <PatternCard key={`${p.phase}-${p.key}`} p={p} />)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="mt-4 pt-3 border-t border-white/8 flex flex-wrap gap-4 text-[10px] text-gray-600">
        <span><span className="inline-block w-3 h-2 bg-emerald-400/70 rounded-sm mr-1 align-middle" />4–7 tick continuation zone</span>
        <span><span className="inline-block w-3 h-2 bg-white/20 rounded-sm mr-1 align-middle" />Outside zone</span>
        <span>RSI &gt;70 = overbought · &lt;30 = oversold</span>
        <span>ADX &gt;25 = trending</span>
        <span>DigitZ ±2 = biased digit</span>
      </div>
    </div>
  );
}
