
import type { MarkovState } from "../workers/dnaWorker";

interface Props {
  markov: MarkovState;
}

const STATES = ["UU", "UD", "DU", "DD"];
const STATE_LABELS: Record<string, string> = {
  UU: "↑↑ Up-Up",
  UD: "↑↓ Up-Dn",
  DU: "↓↑ Dn-Up",
  DD: "↓↓ Dn-Dn",
};

export function MarkovMatrix({ markov }: Props) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-cyan-400 tracking-wider uppercase">
          Markov Chain 2.0
        </h3>
        <div className="flex gap-1">
          {markov.trendLock && (
            <span className="rounded px-2 py-0.5 text-xs bg-blue-500/20 text-blue-400 border border-blue-500/30 font-semibold">
              TREND LOCK
            </span>
          )}
          {markov.fakeOut && (
            <span className="rounded px-2 py-0.5 text-xs bg-orange-500/20 text-orange-400 border border-orange-500/30 font-semibold">
              FAKE-OUT
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {STATES.map((state) => {
          const probs = markov.probabilities[state] || { U: 0.5, D: 0.5 };
          const isActive = markov.currentState === state;
          const isTrendLock = (state === "UU" && probs.U >= 0.65) || (state === "DD" && probs.D >= 0.65);
          const isFakeOut = (state === "UU" && probs.D >= 0.60) || (state === "DD" && probs.U >= 0.60);

          let borderClass = "border-white/10";
          let bgClass = "bg-white/3";
          if (isActive) {
            if (isTrendLock) {
              borderClass = "border-blue-400/60";
              bgClass = "bg-blue-500/15";
            } else if (isFakeOut) {
              borderClass = "border-orange-400/60";
              bgClass = "bg-orange-500/15";
            } else {
              borderClass = "border-cyan-400/60";
              bgClass = "bg-cyan-500/10";
            }
          } else if (isTrendLock) {
            borderClass = "border-blue-500/30";
            bgClass = "bg-blue-500/8";
          }

          return (
            <div
              key={state}
              className={`rounded-lg border ${borderClass} ${bgClass} p-3 transition-all duration-300`}
              data-testid={`markov-state-${state}`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`text-xs font-bold ${isActive ? "text-white" : "text-gray-400"}`}>
                  {STATE_LABELS[state]}
                </span>
                {isActive && (
                  <span className="text-[10px] rounded-full px-1.5 py-0.5 bg-cyan-400/20 text-cyan-400 border border-cyan-400/40">
                    NOW
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-emerald-400 w-4">↑U</span>
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                      style={{ width: `${(probs.U * 100).toFixed(0)}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-gray-300 w-8 text-right font-mono">
                    {(probs.U * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-rose-400 w-4">↓D</span>
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-rose-500 transition-all duration-500"
                      style={{ width: `${(probs.D * 100).toFixed(0)}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-gray-300 w-8 text-right font-mono">
                    {(probs.D * 100).toFixed(0)}%
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 rounded bg-white/5 border border-white/8 px-3 py-2 text-xs">
        <span className="text-gray-400">Regime: </span>
        <span
          className={`font-semibold ${
            markov.dominantBias === "expansion"
              ? "text-blue-400"
              : markov.dominantBias === "reversion"
              ? "text-orange-400"
              : "text-gray-300"
          }`}
        >
          {markov.dominantBias === "expansion"
            ? "Expansion (Trend Lock)"
            : markov.dominantBias === "reversion"
            ? "Mean Reversion (Fake-Out)"
            : "Neutral / Mixed"}
        </span>
      </div>
    </div>
  );
}
