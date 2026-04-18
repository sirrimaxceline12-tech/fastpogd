
import { useMemo, useEffect, useRef } from "react";

interface Props {
  prices: number[];
  windowSize: number;
  ema50: number;
  currentPrice: number;
  isLive?: boolean;
}

export function PriceChart({ prices, windowSize, ema50, currentPrice, isLive }: Props) {
  const pulseRef = useRef(false);

  useEffect(() => {
    pulseRef.current = true;
    const t = setTimeout(() => { pulseRef.current = false; }, 600);
    return () => clearTimeout(t);
  }, [currentPrice]);

  const displayPrices = useMemo(() => {
    return prices.slice(-Math.min(windowSize, 200));
  }, [prices, windowSize]);

  if (displayPrices.length < 2) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm h-full flex items-center justify-center">
        <div className="text-gray-500 text-sm text-center">
          Load price data to see chart
        </div>
      </div>
    );
  }

  const minPrice = Math.min(...displayPrices);
  const maxPrice = Math.max(...displayPrices);
  const range = maxPrice - minPrice || 0.1;
  const padding = range * 0.1;
  const min = minPrice - padding;
  const max = maxPrice + padding;
  const totalRange = max - min;

  const w = 400;
  const h = 120;
  const toX = (i: number) => (i / (displayPrices.length - 1)) * w;
  const toY = (p: number) => h - ((p - min) / totalRange) * h;

  const points = displayPrices.map((p, i) => `${toX(i)},${toY(p)}`).join(" ");
  const emaY = toY(ema50);
  const currentY = toY(currentPrice);
  const lastX = toX(displayPrices.length - 1);

  const priceChange = displayPrices.length > 1
    ? currentPrice - displayPrices[displayPrices.length - 2]
    : 0;

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-cyan-400 tracking-wider uppercase">
            Price Feed
          </h3>
          {isLive && (
            <span className="flex items-center gap-1.5 rounded-full px-2 py-0.5 bg-emerald-500/15 border border-emerald-500/30 text-[10px] text-emerald-400 font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse inline-block" />
              LIVE
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            <div className="w-4 h-0.5 bg-cyan-400" />
            <span className="text-gray-400">Price</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <div className="w-4 border-t border-orange-400/60 border-dashed" />
            <span className="text-gray-400">EMA-50</span>
          </div>
          <div className={`text-sm font-bold font-mono transition-colors duration-300 ${priceChange >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
            {currentPrice.toFixed(2)}
            <span className="text-xs ml-1">
              {priceChange >= 0 ? "▲" : "▼"}{Math.abs(priceChange).toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-28" preserveAspectRatio="none">
        <defs>
          <linearGradient id="priceGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
          </linearGradient>
        </defs>

        <polyline
          points={`${points} ${lastX},${h} 0,${h}`}
          fill="url(#priceGrad)"
          stroke="none"
        />
        <polyline
          points={points}
          fill="none"
          stroke="#06b6d4"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        <line
          x1="0" y1={emaY}
          x2={w} y2={emaY}
          stroke="#f97316"
          strokeWidth="1"
          strokeDasharray="6,4"
          opacity="0.6"
        />

        {/* Current price dot with live ring */}
        {isLive && (
          <circle
            cx={lastX}
            cy={currentY}
            r="10"
            fill="none"
            stroke="#22c55e"
            strokeWidth="1"
            opacity="0.3"
          >
            <animate attributeName="r" from="6" to="14" dur="1.2s" repeatCount="indefinite" />
            <animate attributeName="opacity" from="0.4" to="0" dur="1.2s" repeatCount="indefinite" />
          </circle>
        )}
        <circle cx={lastX} cy={currentY} r="3" fill={isLive ? "#22c55e" : "#06b6d4"} />
        <circle cx={lastX} cy={currentY} r="6" fill="none" stroke={isLive ? "#22c55e" : "#06b6d4"} strokeWidth="1" opacity="0.5" />
      </svg>

      <div className="mt-2 flex justify-between text-[10px] text-gray-500 font-mono">
        <span>{minPrice.toFixed(2)}</span>
        <span>{displayPrices.length} ticks shown</span>
        <span>{maxPrice.toFixed(2)}</span>
      </div>
    </div>
  );
}
