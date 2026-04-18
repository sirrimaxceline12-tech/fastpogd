
import { useState, useCallback } from "react";
import { Activity, Brain, Sliders, Dna, Download } from "lucide-react";
import { useDNA } from "../hooks/useDNA";
import type { DNAResult } from "../hooks/useDNA";
import { DigitEntropyGauge } from "../components/DigitEntropyGauge";
import { MarkovMatrix } from "../components/MarkovMatrix";
import { ExhaustionNeedle } from "../components/ExhaustionNeedle";
import { SignalPanel } from "../components/SignalPanel";
import { RegimeTimeline } from "../components/RegimeTimeline";
import { DataInput } from "../components/DataInput";
import { PriceChart } from "../components/PriceChart";
import { WeatherEngine } from "../components/WeatherEngine";

function exportBotJSON(result: DNAResult, totalTicks: number) {
  const lastRegime = result.regimes[result.regimes.length - 1] ?? null;
  const markovUUprob = result.markov.probabilities["UU"]?.U ?? 0.5;

  const payload = {
    timestamp: new Date().toISOString(),
    current_dna: {
      anchor_digit: result.confidence.anchorDigit,
      avoid_digit: result.confidence.avoidDigit,
      current_price_digit: result.confidence.currentPriceDigit,
      markov_bias_pct: Math.round(markovUUprob * 100),
      markov_state: result.markov.currentState,
      regime: result.markov.dominantBias,
      trend_lock: result.markov.trendLock,
      fake_out: result.markov.fakeOut,
    },
    master_confidence: {
      mcs: parseFloat(result.confidence.mcs.toFixed(2)),
      markov_edge: parseFloat((result.confidence.markovEdge * 100).toFixed(2)),
      strain_ratio: parseFloat((result.confidence.strainRatio * 100).toFixed(2)),
      entropy_bias: parseFloat((result.confidence.entropyBias * 100).toFixed(2)),
      signal: result.confidence.signal,
    },
    exhaustion: {
      ema_50: parseFloat(result.exhaustion.ema50.toFixed(4)),
      strain: parseFloat(result.exhaustion.strain.toFixed(2)),
      strain_ratio: parseFloat((result.exhaustion.strainRatio * 100).toFixed(2)),
      snap_back_alert: result.exhaustion.snapBackAlert,
    },
    active_regime: lastRegime
      ? {
          index: result.regimes.length - 1,
          tick_count: lastRegime.tickCount,
          anchor_digit: lastRegime.anchorDigit,
          markov_bias: lastRegime.markovBias,
          volatility: parseFloat(lastRegime.volatility.toFixed(6)),
          color: lastRegime.dominantColor,
        }
      : null,
    regime_count: result.regimes.length,
    total_ticks: totalTicks,
    window_size: result.windowSize,
    digit_entropy: {
      counts: result.entropy.counts,
      z_scores: result.entropy.zScores.map((z) => parseFloat(z.toFixed(3))),
      anchors: result.entropy.anchors,
      avoids: result.entropy.avoids,
    },
    bot_action:
      result.confidence.mcs > 75 ? "TRADE_TOWARD_ANCHOR" : "WAIT",
    bot_notes:
      result.confidence.mcs > 75
        ? `Confidence ${result.confidence.mcs.toFixed(1)}% — entry conditions met. Target digit: ${result.confidence.anchorDigit ?? "any"}.`
        : `Confidence ${result.confidence.mcs.toFixed(1)}% — below 75% threshold. Standing by.`,
    evolutionary_strategy: (() => {
      const evo = result.evolutionaryState;
      return {
        version: evo.version,
        generatedAt: evo.generatedAt,
        activeRegime: evo.activeRegime,
        persistenceRatio: evo.persistenceRatio,
        regimeDuration: evo.regimeDuration,
        entryGate: evo.entryGate,
        physicsMetrics: evo.physicsMetrics,
        regimeAtlas: evo.regimeAtlas,
        globalConfig: evo.globalConfig,
      };
    })(),
    discovery_intelligence: (() => {
      const live = result.discoveryIntelligence.liveSignal;
      const topSignal = result.discoveryIntelligence.patterns3.find(p => p.promoted)
        ?? result.discoveryIntelligence.patterns4.find(p => p.promoted)
        ?? null;
      return {
        current_rsi: parseFloat(result.discoveryIntelligence.currentRSI.toFixed(1)),
        current_adx: parseFloat(result.discoveryIntelligence.currentADX.toFixed(1)),
        live_signal: live ? {
          pattern: live.key,
          discovery_phase: live.phase,
          signal_direction: live.direction,
          execution_state: live.state,
          confidence_pct: parseFloat(live.confidence.toFixed(1)),
          avg_continuation_ticks: parseFloat(live.avgContinuation.toFixed(2)),
          cancelled: live.cancelled,
          cancel_reason: live.cancelReason ?? null,
          recommended_contract_ticks:
            live.avgContinuation >= 6 ? 3 : live.avgContinuation >= 5 ? 2 : 1,
        } : null,
        top_signal_pattern: topSignal ? {
          key: topSignal.key,
          discovery_phase: topSignal.phase,
          direction: topSignal.direction,
          frequency: topSignal.frequency,
          avg_continuation_ticks: parseFloat(topSignal.avgContinuation.toFixed(2)),
          confidence_pct: parseFloat(topSignal.confidence.toFixed(1)),
          avg_rsi_at_discovery: parseFloat(topSignal.avgRSI.toFixed(1)),
          avg_adx_at_discovery: parseFloat(topSignal.avgADX.toFixed(1)),
          avg_digit_z_at_discovery: parseFloat(topSignal.avgDigitZ.toFixed(3)),
        } : null,
      };
    })(),
  };

  const jsonData = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonData], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "dna-config.json";
  a.click();
  URL.revokeObjectURL(url);
}

export function Dashboard() {
  const [windowSize, setWindowSize] = useState(500);
  const [exportFlash, setExportFlash] = useState(false);

  const { result, isProcessing, totalTicks, loadCSV, addTick, clearData, prices, lastTickPrice, isLive } = useDNA({
    windowSize,
  });

  const handleExport = useCallback(() => {
    if (!result) return;
    exportBotJSON(result, totalTicks);
    setExportFlash(true);
    setTimeout(() => setExportFlash(false), 800);
  }, [result, totalTicks]);

  return (
    <div className="min-h-screen bg-[#0a0d14] text-white">
      <header className="border-b border-white/8 bg-[#0d1017]/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-screen-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center">
              <Dna className="w-4 h-4 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white tracking-wide">
                Step Index 100
              </h1>
              <p className="text-[10px] text-cyan-400/70 tracking-widest uppercase">
                Synthetic DNA Engine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5 text-gray-400" />
              <span className="text-xs text-gray-400">Look-back:</span>
              <input
                type="range"
                min={100}
                max={5000}
                step={100}
                value={windowSize}
                onChange={(e) => setWindowSize(Number(e.target.value))}
                className="w-28 accent-cyan-400"
                data-testid="slider-window-size"
              />
              <span className="text-xs font-mono text-cyan-300 w-12">{windowSize.toLocaleString()}</span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {isLive && (
                <span className="flex items-center gap-1.5 rounded-full px-2 py-0.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse inline-block" />
                  LIVE
                  {lastTickPrice !== null && (
                    <span className="font-mono text-emerald-300 ml-0.5">{lastTickPrice.toFixed(2)}</span>
                  )}
                </span>
              )}
              <Activity className={`w-3.5 h-3.5 ${isProcessing ? "text-yellow-400 animate-pulse" : totalTicks > 0 ? "text-emerald-400" : "text-gray-500"}`} />
              <span className={`font-mono ${isProcessing ? "text-yellow-400" : totalTicks > 0 ? "text-emerald-400" : "text-gray-500"}`}>
                {isProcessing ? "Computing..." : totalTicks > 0 ? `${totalTicks.toLocaleString()} ticks` : "No data"}
              </span>
            </div>

            <button
              onClick={handleExport}
              disabled={!result}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold border transition-all duration-200
                ${result
                  ? exportFlash
                    ? "bg-emerald-500/40 text-emerald-200 border-emerald-400/60 scale-95"
                    : "bg-violet-500/20 text-violet-300 border-violet-500/40 hover:bg-violet-500/35 hover:text-violet-200"
                  : "bg-white/5 text-gray-600 border-white/10 cursor-not-allowed"
                }`}
              data-testid="button-export-json"
            >
              <Download className="w-3.5 h-3.5" />
              {exportFlash ? "Exported!" : "Export Bot JSON"}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-screen-2xl mx-auto px-4 py-4 space-y-4">
        {/* ── Weather Engine — independent from DNA engine ── */}
        <WeatherEngine />

        {result && (
          <div className="rounded-xl border border-white/8 bg-white/3 p-3">
            <RegimeTimeline regimes={result.regimes} totalTicks={totalTicks} />
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-1 space-y-4">
            <DataInput
              onCSVLoad={loadCSV}
              onAddTick={addTick}
              onClear={clearData}
              totalTicks={totalTicks}
              isProcessing={isProcessing}
            />

            {result && (
              <SignalPanel confidence={result.confidence} />
            )}

            {!result && !isProcessing && (
              <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-center">
                <Brain className="w-8 h-8 text-gray-600 mx-auto mb-3" />
                <div className="text-sm text-gray-500">
                  Upload a CSV or connect live to activate the engine
                </div>
                <div className="mt-3 text-xs text-gray-600">
                  Supports CSV (up to 20,000 ticks) or Deriv live stream
                </div>
              </div>
            )}
          </div>

          {result ? (
            <div className="lg:col-span-3 space-y-4">
              <PriceChart
                prices={prices}
                windowSize={windowSize}
                ema50={result.exhaustion.ema50}
                currentPrice={prices[prices.length - 1] || 0}
                isLive={isLive}
              />

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <DigitEntropyGauge entropy={result.entropy} />
                <MarkovMatrix markov={result.markov} />
                <ExhaustionNeedle exhaustion={result.exhaustion} />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center" data-testid="stat-total-ticks">
                  <div className="text-xs text-gray-400 uppercase tracking-wide">Total Ticks</div>
                  <div className="text-xl font-black font-mono text-white mt-1">{totalTicks.toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center" data-testid="stat-window">
                  <div className="text-xs text-gray-400 uppercase tracking-wide">Window</div>
                  <div className="text-xl font-black font-mono text-white mt-1">{result.windowSize.toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center" data-testid="stat-regimes">
                  <div className="text-xs text-gray-400 uppercase tracking-wide">Regimes</div>
                  <div className="text-xl font-black font-mono text-white mt-1">{result.regimes.length}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center" data-testid="stat-current-state">
                  <div className="text-xs text-gray-400 uppercase tracking-wide">Markov State</div>
                  <div className="text-xl font-black font-mono text-cyan-400 mt-1">{result.markov.currentState}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="lg:col-span-3 rounded-xl border border-white/10 bg-white/5 flex items-center justify-center min-h-64">
              {isProcessing ? (
                <div className="text-center space-y-3">
                  <div className="w-10 h-10 border-2 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin mx-auto" />
                  <div className="text-sm text-cyan-400">Reverse-engineering the DNA...</div>
                  <div className="text-xs text-gray-500">Processing in background worker</div>
                </div>
              ) : (
                <div className="text-center text-gray-500">
                  <Dna className="w-12 h-12 mx-auto mb-3 opacity-20" />
                  <div className="text-sm">Engine standing by</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RegimeStateMachinePanel and PatternEvolutionPanel disconnected — Weather Engine is the active strategy layer */}
      </main>
    </div>
  );
}
