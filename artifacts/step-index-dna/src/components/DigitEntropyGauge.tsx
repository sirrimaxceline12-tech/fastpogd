
import type { DigitEntropy } from "../workers/dnaWorker";

interface Props {
  entropy: DigitEntropy;
}

const DIGIT_LABELS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

export function DigitEntropyGauge({ entropy }: Props) {
  const maxCount = Math.max(...entropy.counts, 1);

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-cyan-400 tracking-wider uppercase">
          Digit Entropy
        </h3>
        <div className="flex gap-3 text-xs text-gray-400">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
            Anchor
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
            Avoid
          </span>
        </div>
      </div>

      <div className="flex items-end gap-1.5 h-28">
        {DIGIT_LABELS.map((label, i) => {
          const isAnchor = entropy.anchors.includes(i);
          const isAvoid = entropy.avoids.includes(i);
          const heightPct = Math.max(8, (entropy.counts[i] / maxCount) * 100);
          const z = entropy.zScores[i];

          let barColor = "bg-slate-500/60";
          let glowClass = "";
          if (isAnchor) {
            barColor = "bg-emerald-400";
            glowClass = "shadow-[0_0_12px_rgba(52,211,153,0.7)]";
          } else if (isAvoid) {
            barColor = "bg-rose-500";
            glowClass = "shadow-[0_0_12px_rgba(244,63,94,0.7)]";
          }

          return (
            <div
              key={i}
              className="flex-1 flex flex-col items-center gap-1"
              data-testid={`digit-bar-${i}`}
            >
              <div className="text-[10px] text-gray-500 font-mono">
                {z >= 0 ? "+" : ""}{z.toFixed(1)}
              </div>
              <div className="w-full flex items-end" style={{ height: "72px" }}>
                <div
                  className={`w-full rounded-sm transition-all duration-500 ${barColor} ${glowClass}`}
                  style={{ height: `${heightPct}%` }}
                />
              </div>
              <div className={`text-xs font-bold ${isAnchor ? "text-emerald-400" : isAvoid ? "text-rose-500" : "text-gray-400"}`}>
                {label}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded bg-emerald-500/10 border border-emerald-500/20 px-2 py-1.5">
          <div className="text-emerald-400 font-semibold">Anchors (Z &lt; -2.0)</div>
          <div className="text-gray-300 mt-0.5">
            {entropy.anchors.length > 0 ? entropy.anchors.join(", ") : "None"}
          </div>
        </div>
        <div className="rounded bg-rose-500/10 border border-rose-500/20 px-2 py-1.5">
          <div className="text-rose-400 font-semibold">Avoids (Z &gt; +2.0)</div>
          <div className="text-gray-300 mt-0.5">
            {entropy.avoids.length > 0 ? entropy.avoids.join(", ") : "None"}
          </div>
        </div>
      </div>
    </div>
  );
}
