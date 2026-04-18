
import { useState } from "react";
import type { Regime } from "../workers/dnaWorker";

interface Props {
  regimes: Regime[];
  totalTicks: number;
}

export function RegimeTimeline({ regimes, totalTicks }: Props) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (regimes.length === 0 || totalTicks === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
        <h3 className="text-sm font-semibold text-cyan-400 tracking-wider uppercase mb-3">
          Regime Timeline
        </h3>
        <div className="h-12 rounded-lg bg-white/5 flex items-center justify-center text-gray-500 text-sm">
          Load data to see regime history
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-cyan-400 tracking-wider uppercase">
          Regime Timeline
        </h3>
        <span className="text-xs text-gray-400">{regimes.length} regime{regimes.length !== 1 ? "s" : ""} detected</span>
      </div>

      <div className="relative">
        <div className="flex w-full h-12 rounded-lg overflow-hidden border border-white/10">
          {regimes.map((regime, i) => {
            const width = ((regime.tickCount) / totalTicks) * 100;
            return (
              <div
                key={i}
                className="relative flex-shrink-0 cursor-pointer transition-all duration-200 group"
                style={{
                  width: `${width}%`,
                  minWidth: "2px",
                  backgroundColor: regime.dominantColor,
                  opacity: hoveredIndex === null ? 1 : hoveredIndex === i ? 1 : 0.5,
                  filter: hoveredIndex === i ? "brightness(1.3)" : undefined,
                }}
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
                data-testid={`regime-segment-${i}`}
              />
            );
          })}
        </div>

        {hoveredIndex !== null && regimes[hoveredIndex] && (
          <div className="absolute top-14 left-0 right-0 z-10 pointer-events-none">
            <div
              className="inline-block rounded-lg border border-white/20 bg-gray-900/95 backdrop-blur-sm px-3 py-2 text-xs shadow-xl"
              style={{
                left: `${((regimes[hoveredIndex].startIndex / totalTicks) * 100)}%`,
                position: "absolute",
                maxWidth: "220px",
              }}
            >
              <div className="font-semibold text-white mb-1">
                Regime #{hoveredIndex + 1}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-gray-300">
                <span className="text-gray-400">Ticks:</span>
                <span className="font-mono">{regimes[hoveredIndex].tickCount}</span>
                <span className="text-gray-400">Anchor:</span>
                <span className="font-mono">{regimes[hoveredIndex].anchorDigit !== null ? regimes[hoveredIndex].anchorDigit : "None"}</span>
                <span className="text-gray-400">Bias:</span>
                <span className="font-semibold capitalize">{regimes[hoveredIndex].markovBias}</span>
                <span className="text-gray-400">Volatility:</span>
                <span className="font-mono">{regimes[hoveredIndex].volatility.toFixed(3)}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {regimes.map((regime, i) => (
          <div
            key={i}
            className="flex items-center gap-1.5 text-xs cursor-pointer"
            onMouseEnter={() => setHoveredIndex(i)}
            onMouseLeave={() => setHoveredIndex(null)}
          >
            <div
              className="w-3 h-3 rounded-sm flex-shrink-0"
              style={{ backgroundColor: regime.dominantColor }}
            />
            <span className="text-gray-400">
              #{i + 1} {regime.anchorDigit !== null ? `[${regime.anchorDigit}]` : ""} {regime.tickCount}t
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
