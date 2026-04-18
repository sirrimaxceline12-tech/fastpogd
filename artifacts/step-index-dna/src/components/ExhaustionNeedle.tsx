
import type { StepExhaustion } from "../workers/dnaWorker";

interface Props {
  exhaustion: StepExhaustion;
}

export function ExhaustionNeedle({ exhaustion }: Props) {
  const { strain, strainRatio, ema50, snapBackAlert } = exhaustion;

  const angle = -135 + strainRatio * 270;

  const cx = 100;
  const cy = 100;
  const r = 75;

  const getPoint = (angleDeg: number, radius: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  };

  const arcPath = (startAngle: number, endAngle: number, r: number) => {
    const start = getPoint(startAngle, r);
    const end = getPoint(endAngle, r);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
  };

  const needleEnd = getPoint(angle, 55);

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-cyan-400 tracking-wider uppercase">
          Step Exhaustion
        </h3>
        {snapBackAlert && (
          <span className="rounded px-2 py-0.5 text-xs bg-rose-500/20 text-rose-400 border border-rose-500/30 font-semibold animate-pulse">
            SNAP-BACK ALERT
          </span>
        )}
      </div>

      <div className="flex items-center justify-center">
        <svg viewBox="0 0 200 140" className="w-48 h-32">
          <defs>
            <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#22c55e" />
              <stop offset="50%" stopColor="#eab308" />
              <stop offset="75%" stopColor="#f97316" />
              <stop offset="90%" stopColor="#ef4444" />
              <stop offset="100%" stopColor="#dc2626" />
            </linearGradient>
          </defs>

          <path d={arcPath(-135, 135, r)} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="12" strokeLinecap="round" />
          <path d={arcPath(-135, -135 + strainRatio * 270, r)} fill="none" stroke="url(#gaugeGrad)" strokeWidth="12" strokeLinecap="round" />

          <path d={arcPath(90, 135, r + 6)} fill="none" stroke="rgba(239,68,68,0.4)" strokeWidth="4" strokeLinecap="round" />
          <text x="150" y="50" textAnchor="middle" fontSize="7" fill="rgba(239,68,68,0.7)" fontWeight="bold">CRITICAL</text>
          <text x="150" y="58" textAnchor="middle" fontSize="7" fill="rgba(239,68,68,0.7)" fontWeight="bold">REVERSAL</text>

          <line
            x1={cx}
            y1={cy}
            x2={needleEnd.x}
            y2={needleEnd.y}
            stroke={snapBackAlert ? "#ef4444" : "#e2e8f0"}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx={cx} cy={cy} r="5" fill={snapBackAlert ? "#ef4444" : "#94a3b8"} />

          <text x={cx} y={cy + 25} textAnchor="middle" fontSize="14" fill="white" fontWeight="bold">
            {(strainRatio * 100).toFixed(0)}%
          </text>
          <text x={cx} y={cy + 36} textAnchor="middle" fontSize="7" fill="rgba(255,255,255,0.5)">
            STRAIN RATIO
          </text>
        </svg>
      </div>

      <div className="grid grid-cols-3 gap-2 mt-1 text-xs">
        <div className="text-center">
          <div className="text-gray-400">EMA-50</div>
          <div className="text-white font-mono font-semibold">{ema50.toFixed(2)}</div>
        </div>
        <div className="text-center">
          <div className="text-gray-400">Strain</div>
          <div className="text-white font-mono font-semibold">{strain.toFixed(1)}</div>
        </div>
        <div className="text-center">
          <div className="text-gray-400">24h Max</div>
          <div className="text-white font-mono font-semibold">{exhaustion.maxStrain24h.toFixed(1)}</div>
        </div>
      </div>
    </div>
  );
}
