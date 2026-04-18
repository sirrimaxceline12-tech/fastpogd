
import { useState, useRef, useCallback, useEffect } from "react";
import {
  Cloud, Radio, Upload, Play, ChevronDown,
  TrendingUp, TrendingDown, Minus, FlaskConical, Award,
  Gauge, BarChart2, WifiOff, RefreshCw, Zap,
  CheckCircle2, Activity, GitBranch, Brain, Target,
  Cpu, Microscope, Lock, Unlock, Download,
} from "lucide-react";
import type {
  WeatherTick, RLParams, RLResult, RLTrainingResult,
  ShadowLoopResult, RelaxResult, TightenResult, EvolutionStatus,
  DiscoveryProgress, SeesawResult, DynamicDNA, VirtualWinSnapshot,
  LearningMode, DynamicDNAParam,
} from "../workers/weatherWorker";

// ── Constants ─────────────────────────────────────────────────────────────────
const DERIV_WS_URL = "wss://ws.derivws.com/websockets/v3?app_id=1089";
const DERIV_SYMBOLS = [
  { label: "Step Index 100", value: "stpRNG" },
  { label: "Volatility 100", value: "R_100" },
  { label: "Volatility 75",  value: "R_75"  },
  { label: "Volatility 50",  value: "R_50"  },
];
const MAX_VAULT_DISPLAY    = 20_000;
const SHADOW_LOOP_MS       = 30_000;
const ANTI_STALL_MS        = 300_000;   // 5 min
const DISCOVERY_REFRESH_MS = 15_000;    // re-run discovery scan every 15s
const TIGHTEN_STEP_PCT     = 2;
const RELAX_STEP_PCT       = 2;

// ── CSV parsing ───────────────────────────────────────────────────────────────
interface CSVRow {
  price: number; intensity: number; speed: number; speedStd: number;
  evoRSI: number; evoADX: number; evoBBW: number;
  regime: string; weather: string;
  macdHist: number; macdRising: boolean;
  smiK: number; smiD: number; smiCrossUp: boolean; smiCrossDown: boolean;
  tradeResult: number | null; timestampMs?: number;
}

function parseCSV(text: string): { prices: number[]; rows: CSVRow[] } {
  const lines = text.trim().split("\n");
  if (lines.length < 2) return { prices: [], rows: [] };
  const header = lines[0].split(",").map(h => h.trim().replace(/"/g, ""));
  const col = (n: string) => header.indexOf(n);
  const iPrice = col("Price"), iIntensity = col("Intensity"), iSpeed = col("Speed");
  const iSpeedStd = col("SpeedStd"), iEvoRSI = col("Evo_RSI"), iEvoADX = col("Evo_ADX");
  const iEvoBBW = col("Evo_BBWidth"), iRegime = col("Regime"), iWeather = col("Weather");
  const iMacdHist = col("Scalp_MACDHist"), iMacdRising = col("Scalp_MACDRising");
  const iSmiK = col("Scalp_SMIK"), iSmiD = col("Scalp_SMID");
  const iSmiCrossUp = col("Scalp_SMICrossUp"), iSmiCrossDown = col("Scalp_SMICrossDown");
  const iTradeResult = col("Trade_Result"), iTs = col("Epoch");
  const prices: number[] = [], rows: CSVRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i]; if (!raw.trim()) continue;
    const cols = raw.split(",").map(c => c.replace(/"/g, "").trim());
    const price = parseFloat(cols[iPrice]); if (isNaN(price)) continue;
    prices.push(price);
    rows.push({
      price, intensity: parseFloat(cols[iIntensity]) || 0,
      speed: parseFloat(cols[iSpeed]) || 0, speedStd: parseFloat(cols[iSpeedStd]) || 0,
      evoRSI: parseFloat(cols[iEvoRSI]) || 50, evoADX: parseFloat(cols[iEvoADX]) || 0,
      evoBBW: parseFloat(cols[iEvoBBW]) || 0, regime: cols[iRegime] || "D",
      weather: cols[iWeather] || "FLAT", macdHist: parseFloat(cols[iMacdHist]) || 0,
      macdRising: cols[iMacdRising] === "1", smiK: parseFloat(cols[iSmiK]) || 0,
      smiD: parseFloat(cols[iSmiD]) || 0, smiCrossUp: cols[iSmiCrossUp] === "1",
      smiCrossDown: cols[iSmiCrossDown] === "1",
      tradeResult: cols[iTradeResult] ? parseFloat(cols[iTradeResult]) : null,
      timestampMs: iTs >= 0 ? (parseFloat(cols[iTs]) || 0) * 1000 : undefined,
    });
  }
  return { prices, rows };
}

// ── Evolution log ─────────────────────────────────────────────────────────────
interface EvoLogEntry {
  ts: number;
  type: "shadow" | "relax" | "tighten" | "seed" | "apply" | "seesaw" | "discovery";
  msg: string; wpm?: number;
}

// ══════════════════════════════════════════════════════════════════════════════
// UI ATOMS
// ══════════════════════════════════════════════════════════════════════════════

function GaugeBar({ label, value, min, max, color, decimals = 2, highlight }: {
  label: string; value: number; min: number; max: number;
  color: string; decimals?: number; highlight?: "ok" | "warn" | null;
}) {
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center">
        <span className="text-[10px] text-gray-400 uppercase tracking-wider">{label}</span>
        <span className={`text-xs font-mono font-bold ${highlight === "ok" ? "text-emerald-400" : highlight === "warn" ? "text-rose-400" : "text-white"}`}>
          {value.toFixed(decimals)}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-300 ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function WeatherBadge({ weather, large = false }: { weather: "BULLISH" | "BEARISH" | "FLAT"; large?: boolean }) {
  const cfg = {
    BULLISH: { color: "text-emerald-300", bg: "bg-emerald-500/20 border-emerald-500/40", icon: TrendingUp  },
    BEARISH: { color: "text-rose-300",    bg: "bg-rose-500/20 border-rose-500/40",       icon: TrendingDown },
    FLAT:    { color: "text-amber-300",   bg: "bg-amber-500/20 border-amber-500/40",      icon: Minus        },
  }[weather];
  const Icon = cfg.icon;
  return (
    <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${cfg.bg}`}>
      <Icon className={`${large ? "w-6 h-6" : "w-4 h-4"} ${cfg.color}`} />
      <span className={`font-black tracking-widest ${large ? "text-2xl" : "text-sm"} ${cfg.color}`}>{weather}</span>
    </div>
  );
}

function RegimeBadge({ regime }: { regime: "A" | "B" | "C" | "D" }) {
  const meta = {
    A: { label: "Compression", color: "text-amber-300",  bg: "bg-amber-500/15 border-amber-500/30"  },
    B: { label: "Trend",       color: "text-cyan-300",   bg: "bg-cyan-500/15 border-cyan-500/30"    },
    C: { label: "Mean Rev",    color: "text-rose-300",   bg: "bg-rose-500/15 border-rose-500/30"    },
    D: { label: "Noise",       color: "text-gray-400",   bg: "bg-white/5 border-white/10"           },
  }[regime];
  return (
    <div className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${meta.color} ${meta.bg}`}>
      {regime} · {meta.label}
    </div>
  );
}

function EvolutionStatusBadge({ status }: { status: EvolutionStatus }) {
  if (status === "IDLE")    return <span className="flex items-center gap-1.5 text-[11px] font-bold text-gray-400 bg-white/5 border border-white/10 rounded-full px-3 py-1"><Activity className="w-3 h-3" /> IDLE</span>;
  if (status === "STABLE")  return <span className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-full px-3 py-1"><CheckCircle2 className="w-3 h-3" /> STABLE</span>;
  return <span className="flex items-center gap-1.5 text-[11px] font-bold text-violet-300 bg-violet-500/15 border border-violet-500/30 rounded-full px-3 py-1 animate-pulse"><GitBranch className="w-3 h-3" /> EVOLVING</span>;
}

function LearningModeBadge({ mode }: { mode: LearningMode }) {
  const cfg = {
    DISCOVERY:   { color: "text-amber-300",  bg: "bg-amber-500/15 border-amber-500/30",  icon: Microscope,  label: "DISCOVERY" },
    CALIBRATING: { color: "text-cyan-300",   bg: "bg-cyan-500/15 border-cyan-500/30",    icon: Cpu,         label: "CALIBRATING" },
    OPTIMIZED:   { color: "text-emerald-300",bg: "bg-emerald-500/15 border-emerald-500/30",icon: Brain,      label: "OPTIMIZED" },
  }[mode];
  const Icon = cfg.icon;
  return (
    <span className={`flex items-center gap-1.5 text-[11px] font-bold rounded-full px-3 py-1 border ${cfg.color} ${cfg.bg}`}>
      <Icon className="w-3 h-3" /> {cfg.label}
    </span>
  );
}

function MACDSparkline({ history }: { history: number[] }) {
  const max = Math.max(...history.map(Math.abs), 0.0001);
  const w = 4, gap = 1, svgW = history.length * (w + gap), svgH = 40, mid = svgH / 2;
  return (
    <svg width={svgW} height={svgH} className="overflow-visible">
      {history.map((v, i) => {
        const barH = Math.max(1, (Math.abs(v) / max) * (mid - 2));
        return <rect key={i} x={i*(w+gap)} y={v>=0?mid-barH:mid} width={w} height={barH} fill={v>=0?"#10b981":"#f43f5e"} opacity={0.8}/>;
      })}
      <line x1={0} y1={mid} x2={svgW} y2={mid} stroke="rgba(255,255,255,0.1)" strokeWidth={1}/>
    </svg>
  );
}

function RLCard({ result, rank, onApply }: { result: RLResult; rank: number; onApply: (p: RLParams) => void }) {
  const [exp, setExp] = useState(false);
  return (
    <div className={`rounded-xl border p-3 space-y-2 ${rank===0?"border-emerald-500/50 bg-emerald-500/8":"border-white/10 bg-white/3"}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {rank===0 && <Award className="w-4 h-4 text-emerald-400"/>}
          <span className="text-xs font-bold text-white">#{rank+1}</span>
          {result.harmonyClock && <span className="text-[10px] bg-violet-500/30 border border-violet-500/50 text-violet-300 px-1.5 py-0.5 rounded font-bold">5-STREAK</span>}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono">WPM: <span className="text-cyan-400 font-bold">{result.wpm.toFixed(2)}</span></span>
          <span className="text-xs font-mono">WR: <span className={result.winRate>=60?"text-emerald-400":"text-amber-400"}>{result.winRate.toFixed(1)}%</span></span>
          <button onClick={() => setExp(e=>!e)} className="text-gray-500 hover:text-gray-300">
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${exp?"rotate-180":""}`}/>
          </button>
        </div>
      </div>
      {exp && (
        <div className="border-t border-white/10 pt-2 space-y-1.5">
          <div className="grid grid-cols-3 gap-x-4 gap-y-1 text-[10px] font-mono">
            {[["Int Cap", result.params.intensityCap.toFixed(2)],["Stb Ceil", result.params.stabilityCeiling.toFixed(6)],
              ["Hist Min", result.params.explosiveHistMin.toFixed(4)],["Min ADX", result.params.minADX.toFixed(1)],
              ["Max BBW", result.params.maxBBW.toFixed(3)],["Score", result.score.toString()]]
              .map(([k,v]) => <div key={k} className="flex justify-between gap-1"><span className="text-gray-500">{k}</span><span className="text-cyan-300">{v}</span></div>)}
          </div>
          <button onClick={() => onApply(result.params)} className="w-full mt-1 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-xs font-bold py-1.5 hover:bg-cyan-500/30 transition-colors">
            Apply to Cockpit
          </button>
        </div>
      )}
    </div>
  );
}

// ── Dynamic DNA param row ─────────────────────────────────────────────────────
function DNAParamRow({ param }: { param: DynamicDNAParam }) {
  return (
    <div className={`flex items-start justify-between gap-2 px-2 py-1.5 rounded-lg text-[10px] font-mono ${
      param.type === "dynamic" ? "bg-violet-500/8 border border-violet-500/20" : "bg-white/3"
    }`}>
      <div className="flex items-center gap-1.5 shrink-0">
        {param.type === "dynamic" ? <Unlock className="w-2.5 h-2.5 text-violet-400"/> : <Lock className="w-2.5 h-2.5 text-gray-500"/>}
        <span className={param.type === "dynamic" ? "text-violet-300 font-bold" : "text-gray-400"}>{param.field}</span>
      </div>
      <div className="text-right">
        <span className="text-cyan-300 font-bold">{param.value.toFixed(6).replace(/\.?0+$/,"")}</span>
        {param.type === "dynamic" && param.conditionLabel && (
          <div className="text-violet-400/70 text-[9px] mt-0.5">{param.conditionLabel}</div>
        )}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ══════════════════════════════════════════════════════════════════════════════

export function WeatherEngine() {
  // CSV
  const [csvRows, setCsvRows] = useState<CSVRow[]>([]);
  const [csvTickCount, setCsvTickCount] = useState(0);

  // Live WebSocket
  const livePricesRef = useRef<number[]>([]);
  const [wsStatus, setWsStatus] = useState<"idle"|"connecting"|"connected"|"error">("idle");
  const [wsTickCount, setWsTickCount] = useState(0);
  const [symbol, setSymbol] = useState("stpRNG");
  const wsRef = useRef<WebSocket | null>(null);

  // Worker
  const workerRef = useRef<Worker | null>(null);

  // Cockpit
  const [liveTick, setLiveTick] = useState<WeatherTick | null>(null);
  const [macdHistory, setMacdHistory] = useState<number[]>([]);
  const [vaultSize, setVaultSize] = useState(0);

  // Applied DNA
  const [appliedParams, setAppliedParams] = useState<RLParams | null>(null);
  const appliedParamsRef = useRef<RLParams | null>(null);
  const [appliedScore, setAppliedScore] = useState(0);
  const appliedScoreRef = useRef(0);

  // Evolution
  const [evoStatus, setEvoStatus] = useState<EvolutionStatus>("IDLE");
  const [evoLog, setEvoLog] = useState<EvoLogEntry[]>([]);
  const [shadowCountdown, setShadowCountdown] = useState(30);
  const shadowIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const shadowCDRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // WPM & session
  const sessionStartRef = useRef<number | null>(null);
  const [sessionWins, setSessionWins] = useState(0);
  const [sessionLosses, setSessionLosses] = useState(0);
  const [wpm, setWpm] = useState(0);
  const sessionWinsRef = useRef(0), sessionLossesRef = useRef(0);
  const lastSignalAtRef = useRef<number>(Date.now());
  const [flatMinutes, setFlatMinutes] = useState(0);

  // Anti-stall
  const antiStallRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // T+3 pending outcomes
  const pendingRef = useRef<{tickIdx:number;dir:"BUY"|"SELL";entryPrice:number;tick:WeatherTick}[]>([]);
  const tickIdxRef = useRef(0);

  // ── Discovery / Zero-Start ─────────────────────────────────────────────────
  const [learningMode, setLearningMode] = useState<LearningMode>("DISCOVERY");
  const [discoveryProgress, setDiscoveryProgress] = useState(0);
  const [discoverySamples, setDiscoverySamples] = useState(0);
  const [discoveryStreaks, setDiscoveryStreaks] = useState(0);
  const [discoveryWpm, setDiscoveryWpm] = useState(0);
  const [discoveryWinRate, setDiscoveryWinRate] = useState(0);
  const [snapshotsRef] = useState<{ current: VirtualWinSnapshot[] }>({ current: [] });
  const discoveryIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Seesaw ────────────────────────────────────────────────────────────────
  const [seesawResult, setSeesawResult] = useState<SeesawResult | null>(null);
  const [isRunSeesaw, setIsRunSeesaw] = useState(false);

  // ── Dynamic DNA ───────────────────────────────────────────────────────────
  const [dynamicDNA, setDynamicDNA] = useState<DynamicDNA | null>(null);

  // ── RL Lab ────────────────────────────────────────────────────────────────
  const [isTraining, setIsTraining] = useState(false);
  const [rlProgress, setRLProgress] = useState(0);
  const [rlResult, setRLResult] = useState<RLTrainingResult | null>(null);

  const [tab, setTab] = useState<"cockpit"|"lab"|"dna">("cockpit");
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const pushLog = useCallback((type: EvoLogEntry["type"], msg: string, wpmVal?: number) => {
    setEvoLog(prev => [{ ts: Date.now(), type, msg, wpm: wpmVal }, ...prev].slice(0, 60));
  }, []);

  // ── Apply params ─────────────────────────────────────────────────────────
  const applyParamsInternal = useCallback((params: RLParams, score: number, source: string) => {
    setAppliedParams(params); appliedParamsRef.current = params;
    setAppliedScore(score);   appliedScoreRef.current = score;
    if (source === "apply") pushLog("apply", "Params manually applied to cockpit");
  }, [pushLog]);

  const applyParams = useCallback((params: RLParams) => {
    applyParamsInternal(params, appliedScoreRef.current, "apply");
    setTab("cockpit");
  }, [applyParamsInternal]);

  // ── Worker setup ─────────────────────────────────────────────────────────
  useEffect(() => {
    const worker = new Worker(new URL("../workers/weatherWorker.ts", import.meta.url), { type: "module" });

    worker.onmessage = (e) => {
      const { type, data } = e.data;

      if (type === "ticks_result") {
        const ticks = data as WeatherTick[];
        if (ticks.length > 0) {
          setLiveTick(ticks[ticks.length - 1]);
          setMacdHistory(ticks.slice(-40).map(t => t.macdHist));
        }
      }

      if (type === "live_tick") {
        const tick = data as WeatherTick;
        setLiveTick(tick);
        setMacdHistory(prev => [...prev.slice(-39), tick.macdHist]);

        const idx = tickIdxRef.current++;
        const resolved = pendingRef.current.filter(p => idx - p.tickIdx >= 3);
        pendingRef.current = pendingRef.current.filter(p => idx - p.tickIdx < 3);

        for (const out of resolved) {
          const won = out.dir === "BUY" ? tick.price > out.entryPrice : tick.price < out.entryPrice;
          if (won) {
            sessionWinsRef.current++;
            setSessionWins(sessionWinsRef.current);
          } else {
            sessionLossesRef.current++;
            setSessionLosses(sessionLossesRef.current);
            if (appliedParamsRef.current) {
              worker.postMessage({ type: "tighten_params", data: { params: appliedParamsRef.current, tick: out.tick, stepPct: TIGHTEN_STEP_PCT } });
            }
          }
          if (sessionStartRef.current) {
            const mins = (Date.now() - sessionStartRef.current) / 60000;
            const newWpm = sessionWinsRef.current / Math.max(mins, 0.1);
            setWpm(newWpm);
          }
        }

        if (appliedParamsRef.current) {
          const p = appliedParamsRef.current;
          if (tick.intensity < p.intensityCap && tick.evoADX >= p.minADX &&
              tick.evoBBW <= p.maxBBW && tick.speedStd <= p.stabilityCeiling) {
            let dir: "BUY" | "SELL" | null = null;
            if (tick.weather==="BULLISH" && tick.smiCrossUp && tick.macdHist>p.explosiveHistMin && tick.macdRising) dir="BUY";
            else if (tick.weather==="BEARISH" && tick.smiCrossDown && tick.macdHist<-p.explosiveHistMin && !tick.macdRising) dir="SELL";
            if (dir) {
              lastSignalAtRef.current = Date.now();
              if (!sessionStartRef.current) sessionStartRef.current = Date.now();
              pendingRef.current.push({ tickIdx: idx, dir, entryPrice: tick.price, tick });
            }
          }
        }
      }

      if (type === "vault_size") {
        const { size } = data as { size: number; max: number };
        setVaultSize(size);
      }

      if (type === "rl_progress") {
        const { iter, total } = data as { iter: number; total: number };
        setRLProgress(Math.round((iter / total) * 100));
      }

      if (type === "rl_result") {
        const res = data as RLTrainingResult;
        setRLResult(res);
        setIsTraining(false);
        setRLProgress(100);
        if (res.source === "csv" && !appliedParamsRef.current) {
          applyParamsInternal(res.best.params, res.best.score, "seed");
          pushLog("seed", `Foundational DNA seeded from CSV: WPM=${res.best.wpm.toFixed(2)}`, res.best.wpm);
        }
      }

      if (type === "shadow_result") {
        const res = data as ShadowLoopResult;
        setEvoStatus(res.status);
        if (res.improved && res.newParams) {
          applyParamsInternal(res.newParams, res.newScore, "shadow");
          pushLog("shadow", `Shadow upgraded DNA: ${res.reason}`, res.wpm);
        } else {
          pushLog("shadow", res.reason, res.wpm);
        }
      }

      if (type === "relax_result") {
        const res = data as RelaxResult;
        applyParamsInternal(res.params, appliedScoreRef.current, "relax");
        pushLog("relax", `Anti-stall: relaxed ${res.relaxedField} by ${res.relaxPct}%`);
      }

      if (type === "tighten_result") {
        const res = data as TightenResult;
        applyParamsInternal(res.params, appliedScoreRef.current, "tighten");
        pushLog("tighten", `Tightened ${res.tightenedField} after loss`);
      }

      if (type === "discovery_progress") {
        const dp = data as DiscoveryProgress;
        setLearningMode(dp.mode);
        setDiscoveryProgress(dp.progress);
        setDiscoverySamples(dp.samples);
        setDiscoveryStreaks(dp.streakSnapshotCount);
        setDiscoveryWpm(dp.wpm);
        setDiscoveryWinRate(dp.winRate);
        // Auto-apply broad discovery params if no params yet
        if (!appliedParamsRef.current && dp.mode === "DISCOVERY") {
          applyParamsInternal(dp.params, 0, "discovery");
          pushLog("discovery", "Zero-Start: broad discovery params activated");
        }
      }

      if (type === "snapshots_ready") {
        const { snapshots, stats, mode } = data as { snapshots: VirtualWinSnapshot[]; stats: { wpm: number; winRate: number; maxStreak: number }; mode: LearningMode };
        snapshotsRef.current = snapshots;
        setLearningMode(mode);
        // Build dynamic DNA from snapshots
        worker.postMessage({
          type: "build_dynamic_dna",
          data: { snapshots, params: appliedParamsRef.current, stats },
        });
        pushLog("discovery", `${mode}: ${snapshots.length} win samples accumulated. Rebuilding DNA…`, stats.wpm);
      }

      if (type === "dynamic_dna_result") {
        const dna = data as DynamicDNA;
        setDynamicDNA(dna);
        // Auto-push the static values as applied params if we reached OPTIMIZED
        if (dna.mode === "OPTIMIZED" && appliedParamsRef.current) {
          const newParams = { ...appliedParamsRef.current };
          for (const p of dna.params) {
            (newParams as Record<string, number>)[p.field] = p.value;
          }
          applyParamsInternal(newParams, appliedScoreRef.current, "shadow");
          pushLog("discovery", `OPTIMIZED: Dynamic DNA auto-applied to cockpit. ${dna.sampleCount} samples.`, dna.wpm);
        }
      }

      if (type === "seesaw_result") {
        const res = data as SeesawResult;
        setSeesawResult(res);
        setIsRunSeesaw(false);
        if (res) {
          applyParamsInternal(res.params, appliedScoreRef.current, "seesaw");
          if (res.dynamicDNA) setDynamicDNA(res.dynamicDNA);
          pushLog("seesaw", `Seesaw ${res.peakReached?"PEAK found":"complete"}: WPM=${res.wpm.toFixed(2)} WR=${res.winRate.toFixed(1)}% action=${res.action}`, res.wpm);
        }
      }
    };

    workerRef.current = worker;
    return () => worker.terminate();
  }, [applyParamsInternal, pushLog]);

  // ── Shadow loop ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (shadowIntervalRef.current) clearInterval(shadowIntervalRef.current);
    if (shadowCDRef.current) clearInterval(shadowCDRef.current);
    shadowCDRef.current = setInterval(() => setShadowCountdown(p => p <= 1 ? 30 : p - 1), 1000);
    shadowIntervalRef.current = setInterval(() => {
      setShadowCountdown(30);
      const isLive = wsRef.current?.readyState === WebSocket.OPEN;
      if (!isLive || !workerRef.current) return;
      workerRef.current.postMessage({ type: "run_shadow_rl", data: { currentParams: appliedParamsRef.current, currentScore: appliedScoreRef.current } });
    }, SHADOW_LOOP_MS);
    return () => { if (shadowIntervalRef.current) clearInterval(shadowIntervalRef.current); if (shadowCDRef.current) clearInterval(shadowCDRef.current); };
  }, []);

  // ── Discovery refresh loop (15s) ─────────────────────────────────────────
  useEffect(() => {
    if (discoveryIntervalRef.current) clearInterval(discoveryIntervalRef.current);
    discoveryIntervalRef.current = setInterval(() => {
      const isLive = wsRef.current?.readyState === WebSocket.OPEN;
      if (!isLive || !workerRef.current) return;
      workerRef.current.postMessage({ type: "run_discovery", data: { params: appliedParamsRef.current } });
    }, DISCOVERY_REFRESH_MS);
    return () => { if (discoveryIntervalRef.current) clearInterval(discoveryIntervalRef.current); };
  }, []);

  // ── Anti-stall ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (antiStallRef.current) clearInterval(antiStallRef.current);
    antiStallRef.current = setInterval(() => {
      const isLive = wsRef.current?.readyState === WebSocket.OPEN;
      if (!isLive || !appliedParamsRef.current) return;
      const flatMs = Date.now() - lastSignalAtRef.current;
      setFlatMinutes(Math.floor(flatMs / 60000));
      if (flatMs > ANTI_STALL_MS) {
        pushLog("relax", `Anti-stall: ${Math.floor(flatMs / 60000)}m FLAT — relaxing filters`);
        workerRef.current?.postMessage({ type: "relax_params", data: { params: appliedParamsRef.current, stepPct: RELAX_STEP_PCT } });
        lastSignalAtRef.current = Date.now();
      }
    }, 30_000);
    return () => { if (antiStallRef.current) clearInterval(antiStallRef.current); };
  }, [pushLog]);

  // ── CSV load ────────────────────────────────────────────────────────────
  const handleCSVFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = ev => {
      const text = ev.target?.result as string; if (!text) return;
      const { prices, rows } = parseCSV(text);
      setCsvRows(rows); setCsvTickCount(prices.length);
      if (prices.length >= 50 && workerRef.current) {
        workerRef.current.postMessage({ type: "compute_ticks", data: { prices } });
      }
      pushLog("seed", `CSV loaded: ${prices.length} rows`);
    };
    reader.readAsText(file);
  }, [pushLog]);

  // ── Live WebSocket ──────────────────────────────────────────────────────
  const connectLive = useCallback(() => {
    if (wsRef.current) wsRef.current.close();
    setWsStatus("connecting"); setWsTickCount(0);
    livePricesRef.current = [];
    tickIdxRef.current = 0;
    sessionStartRef.current = null;
    sessionWinsRef.current = 0; sessionLossesRef.current = 0;
    setSessionWins(0); setSessionLosses(0); setWpm(0);
    lastSignalAtRef.current = Date.now();
    setDiscoveryProgress(0); setDiscoverySamples(0);

    // If no CSV loaded → zero-start with broad params immediately
    if (!appliedParamsRef.current) {
      applyParamsInternal({
        intensityCap: 3.0, stabilityCeiling: 0.002, explosiveHistMin: 0.00001,
        smiOversold: -80, smiOverbought: 80, rsiCallMin: 20, rsiPutMax: 80, minADX: 0, maxBBW: 3.0,
      }, 0, "discovery");
      setLearningMode("DISCOVERY");
      pushLog("discovery", "Zero-Start: connecting live — broad discovery activated (no CSV)");
    }

    const ws = new WebSocket(DERIV_WS_URL);
    ws.onopen = () => { setWsStatus("connected"); ws.send(JSON.stringify({ ticks: symbol, subscribe: 1 })); };
    ws.onclose = ev => { setWsStatus(ev.code===1000?"idle":"error"); wsRef.current=null; setEvoStatus("IDLE"); };
    ws.onerror = () => { setWsStatus("error"); wsRef.current=null; };
    ws.onmessage = ev => {
      const d = JSON.parse(ev.data as string);
      if (d.error || d.msg_type !== "tick") return;
      const price = d.tick?.quote as number; if (!price) return;
      livePricesRef.current.push(price);
      if (livePricesRef.current.length > MAX_VAULT_DISPLAY) livePricesRef.current.shift();
      setWsTickCount(n => n + 1);
      if (livePricesRef.current.length >= 50 && workerRef.current)
        workerRef.current.postMessage({ type: "compute_live", data: { prices: [...livePricesRef.current] } });
    };
    wsRef.current = ws;
  }, [symbol, applyParamsInternal, pushLog]);

  const disconnectLive = useCallback(() => {
    wsRef.current?.close(1000, "user");
    setWsStatus("idle"); setEvoStatus("IDLE");
  }, []);

  // ── RL Training ─────────────────────────────────────────────────────────
  const startTraining = useCallback((src: "csv" | "live" = "csv") => {
    if (!workerRef.current) return;
    const rows = src === "live"
      ? livePricesRef.current.map((_, i) => ({ price: 0, intensity: 0, speed: 0, speedStd: 0, evoRSI: 50, evoADX: 0, evoBBW: 0, regime: "D", weather: "FLAT", macdHist: 0, macdRising: false, smiK: 0, smiD: 0, smiCrossUp: false, smiCrossDown: false, tradeResult: null, timestampMs: i * 1000 }))
      : csvRows;
    if (rows.length < 100) return;
    setIsTraining(true); setRLProgress(0); setRLResult(null);
    workerRef.current.postMessage({ type: "run_rl", data: { rows, iterations: 600, source: src } });
  }, [csvRows]);

  const runSeesaw = useCallback(() => {
    if (!workerRef.current || !appliedParamsRef.current) return;
    setIsRunSeesaw(true);
    workerRef.current.postMessage({
      type: "run_seesaw",
      data: { currentParams: appliedParamsRef.current, snapshots: snapshotsRef.current },
    });
    pushLog("seesaw", "WPM Seesaw optimizer started…");
  }, [pushLog]);

  const exportDNA = useCallback(() => {
    const payload = dynamicDNA ?? {
      params: appliedParams ? Object.entries(appliedParams).map(([k,v]) => ({ field: k, type: "static", value: v })) : [],
      wpm, winRate: totalTrades > 0 ? (sessionWins / totalTrades) * 100 : 0,
      maxStreak: 0, sampleCount: discoverySamples, mode: learningMode,
      generatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "weather-dynamic-dna.json"; a.click();
    URL.revokeObjectURL(url);
  }, [dynamicDNA, appliedParams, wpm, discoverySamples, learningMode]);

  const isLive = wsStatus === "connected";
  const hasCockpitData = liveTick !== null;
  const hasCsvData = csvTickCount > 0;
  const totalTrades = sessionWins + sessionLosses;

  function approvesTick(tick: WeatherTick, params: RLParams) {
    return tick.intensity < params.intensityCap && tick.evoADX >= params.minADX &&
      tick.evoBBW <= params.maxBBW && tick.speedStd <= params.stabilityCeiling;
  }
  const isGreen = hasCockpitData && appliedParams ? approvesTick(liveTick!, appliedParams) : null;
  const vaultPct = Math.min(100, (vaultSize / MAX_VAULT_DISPLAY) * 100);

  return (
    <div className="rounded-2xl border border-white/12 bg-gradient-to-br from-[#0d1117] to-[#0a0d14] overflow-hidden shadow-2xl">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="border-b border-white/10 bg-white/3 px-5 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center">
            <Cloud className="w-4 h-4 text-amber-400"/>
          </div>
          <div>
            <h2 className="text-sm font-black text-white tracking-wide">Weather Engine · Zero-Start Brain</h2>
            <p className="text-[10px] text-amber-400/70 tracking-widest uppercase">Continuous Adaptive Evolutionary Optimizer v3</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isLive && <span className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-full px-3 py-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"/> LIVE · {wsTickCount.toLocaleString()}</span>}
          {hasCsvData && !isLive && <span className="text-[11px] font-bold text-cyan-300 bg-cyan-500/15 border border-cyan-500/30 rounded-full px-3 py-1">CSV · {csvTickCount.toLocaleString()}</span>}
          {isLive && sessionStartRef.current && <span className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-300 bg-cyan-500/15 border border-cyan-500/30 rounded-full px-3 py-1"><Zap className="w-3 h-3"/> {wpm.toFixed(2)} WPM</span>}
          <LearningModeBadge mode={learningMode}/>
          <EvolutionStatusBadge status={evoStatus}/>
          {appliedParams && <span className={`text-[11px] font-bold rounded-full px-3 py-1 border ${isGreen===true?"text-emerald-300 bg-emerald-500/15 border-emerald-500/30":isGreen===false?"text-rose-300 bg-rose-500/15 border-rose-500/30":"text-gray-400 bg-white/5 border-white/10"}`}>{isGreen===true?"✓ ENV GREEN":isGreen===false?"✕ ENV RED":"ENV —"}</span>}
          <div className="flex rounded-lg bg-white/5 border border-white/10 p-0.5">
            {(["cockpit","lab","dna"] as const).map(t => (
              <button key={t} onClick={() => setTab(t)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-all ${
                tab===t ? t==="cockpit"?"bg-amber-500/30 text-amber-300 border border-amber-500/40"
                         : t==="lab"?"bg-violet-500/30 text-violet-300 border border-violet-500/40"
                         : "bg-cyan-500/30 text-cyan-300 border border-cyan-500/40"
                : "text-gray-400 hover:text-gray-200"}`}>
                {t==="cockpit"?<Gauge className="w-3.5 h-3.5"/>:t==="lab"?<FlaskConical className="w-3.5 h-3.5"/>:<Brain className="w-3.5 h-3.5"/>}
                {t==="cockpit"?"Cockpit":t==="lab"?"RL Lab":"Active DNA"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Data source bar ────────────────────────────────────────────────── */}
      <div className="border-b border-white/8 px-5 py-2.5 flex items-center gap-3 bg-white/2 flex-wrap">
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 cursor-pointer text-xs transition-all ${dragOver?"border-cyan-400 bg-cyan-500/15 text-cyan-300":"border-white/15 bg-white/5 text-gray-400 hover:border-white/30"}`}
          onDragOver={e=>{e.preventDefault();setDragOver(true);}} onDragLeave={()=>setDragOver(false)}
          onDrop={e=>{e.preventDefault();setDragOver(false);const f=e.dataTransfer.files[0];if(f)handleCSVFile(f);}}
          onClick={()=>fileRef.current?.click()}>
          <Upload className="w-3.5 h-3.5"/>
          <span>{hasCsvData?`${csvTickCount.toLocaleString()} rows`:"Upload 3Tick CSV (optional)"}</span>
        </div>
        <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={e=>e.target.files?.[0]&&handleCSVFile(e.target.files[0])}/>
        <div className="relative">
          <select value={symbol} onChange={e=>setSymbol(e.target.value)} disabled={isLive}
            className="appearance-none rounded-lg bg-white/8 border border-white/15 text-white px-3 py-1.5 text-xs font-mono pr-7 focus:outline-none disabled:opacity-50">
            {DERIV_SYMBOLS.map(s=><option key={s.value} value={s.value} className="bg-gray-900">{s.label}</option>)}
          </select>
          <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400 pointer-events-none"/>
        </div>
        {!isLive ? (
          <button onClick={connectLive} disabled={wsStatus==="connecting"}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 px-3 py-1.5 text-xs font-bold hover:bg-emerald-500/30 transition-colors disabled:opacity-50">
            <Radio className="w-3.5 h-3.5 animate-pulse"/>
            {wsStatus==="connecting"?"Connecting…":"Connect Live"}
          </button>
        ) : (
          <button onClick={disconnectLive} className="flex items-center gap-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 px-3 py-1.5 text-xs font-bold hover:bg-rose-500/30 transition-colors">
            <WifiOff className="w-3.5 h-3.5"/> Disconnect
          </button>
        )}
        {isLive && (
          <div className="flex items-center gap-3 text-[10px] text-gray-500 font-mono ml-auto flex-wrap">
            {/* 20k Vault fill bar */}
            <div className="flex items-center gap-1.5">
              <span className="text-gray-600">Vault</span>
              <div className="w-20 h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div className="h-full bg-violet-500 rounded-full transition-all" style={{width:`${vaultPct}%`}}/>
              </div>
              <span className="text-violet-400 font-bold">{vaultSize.toLocaleString()}/20k</span>
            </div>
            <div className="flex items-center gap-1.5">
              <RefreshCw className="w-3 h-3 text-violet-400 animate-spin" style={{animationDuration:"3s"}}/>
              Shadow <span className="text-violet-400 font-bold">{shadowCountdown}s</span>
            </div>
          </div>
        )}
        {wsStatus==="error" && <span className="text-xs text-rose-400">Connection failed</span>}
      </div>

      {/* ── Learning Progress bar (always visible when live) ─────────────── */}
      {isLive && (
        <div className="px-5 py-3 border-b border-white/8 bg-black/20 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-mono">
            <div className="flex items-center gap-2">
              <Brain className="w-3 h-3 text-amber-400"/>
              <span className="text-gray-400 uppercase tracking-wider">Learning Progress</span>
              <LearningModeBadge mode={learningMode}/>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-gray-500">Win Samples: <span className="text-emerald-400 font-bold">{discoverySamples}</span></span>
              <span className="text-gray-500">Streak Snaps: <span className="text-cyan-400 font-bold">{discoveryStreaks}</span></span>
              <span className="text-gray-500">WPM: <span className="text-cyan-400 font-bold">{discoveryWpm.toFixed(2)}</span></span>
              <span className="text-gray-500">WR: <span className={discoveryWinRate>=80?"text-emerald-400":"text-amber-400"}>{discoveryWinRate.toFixed(1)}%</span></span>
            </div>
          </div>
          {/* Segmented progress bar: 0→50 = DISCOVERY, 50→200 = CALIBRATING, 200 = OPTIMIZED */}
          <div className="relative h-3 rounded-full bg-white/8 overflow-hidden">
            <div className={`h-full rounded-full transition-all duration-700 ${
              learningMode==="OPTIMIZED"?"bg-gradient-to-r from-emerald-500 to-cyan-500":
              learningMode==="CALIBRATING"?"bg-gradient-to-r from-amber-500 to-cyan-500":"bg-gradient-to-r from-amber-500 to-amber-400"
            }`} style={{width:`${discoveryProgress}%`}}/>
            {/* Phase markers */}
            {[25, 100].map(pctMark => (
              <div key={pctMark} className="absolute top-0 bottom-0 w-px bg-white/20" style={{left:`${pctMark}%`}}/>
            ))}
          </div>
          <div className="flex justify-between text-[9px] text-gray-600 px-0.5">
            <span>0</span><span className="text-amber-600">Discovery ▸ 50</span><span className="text-cyan-600">Calibrating ▸ 200</span><span className="text-emerald-600">Optimized</span>
          </div>
        </div>
      )}

      {/* ══ COCKPIT TAB ═══════════════════════════════════════════════════════ */}
      {tab === "cockpit" && (
        <div className="p-5 space-y-4">
          {!hasCockpitData ? (
            <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
              <Brain className="w-10 h-10 text-amber-400/30 animate-pulse"/>
              <p className="text-sm text-gray-500">Connect live to activate Zero-Start autonomous evolution</p>
              <p className="text-xs text-gray-600">No CSV needed — the brain builds from scratch using live ticks</p>
            </div>
          ) : (
            <>
              {/* ── Session stats ────────────────────────────────────────── */}
              {isLive && (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/8 p-3 text-center md:col-span-1">
                    <div className="text-[10px] text-cyan-400/70 uppercase tracking-widest">Wins / Min</div>
                    <div className={`text-2xl font-black font-mono mt-1 ${wpm>=1?"text-emerald-400":"text-cyan-300"}`}>{wpm.toFixed(2)}</div>
                    <div className={`text-[10px] mt-0.5 ${wpm>=1?"text-emerald-400":"text-gray-500"}`}>{wpm>=1?"✓ WPM FLOOR HIT":"< 1.0 target"}</div>
                  </div>
                  {[
                    { label:"Session Wins",   value:sessionWins,   color:"text-emerald-400", border:"border-emerald-500/20", bg:"bg-emerald-500/5" },
                    { label:"Session Losses", value:sessionLosses, color:"text-rose-400",    border:"border-rose-500/20",    bg:"bg-rose-500/5"    },
                    { label:"Win Rate",       value:totalTrades>0?(sessionWins/totalTrades*100).toFixed(1)+"%":"—",
                      color:totalTrades>0&&sessionWins/totalTrades>=0.8?"text-emerald-400":"text-amber-400", border:"border-white/10", bg:"bg-white/3" },
                    { label:"Flat Streak",    value:flatMinutes>0?`${flatMinutes}m`:"—",
                      color:flatMinutes>=4?"text-rose-400":flatMinutes>=2?"text-amber-400":"text-gray-400",
                      border:flatMinutes>=5?"border-rose-500/30":"border-white/10", bg:flatMinutes>=5?"bg-rose-500/8":"bg-white/3" },
                  ].map(s => (
                    <div key={s.label} className={`rounded-xl border ${s.border} ${s.bg} p-3 text-center`}>
                      <div className="text-[10px] text-gray-500 uppercase">{s.label}</div>
                      <div className={`text-xl font-black font-mono mt-1 ${s.color}`}>{s.value}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* ── 3-col indicator grid ──────────────────────────────────── */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Left: Weather + MACD */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-white/3 p-4 flex flex-col items-center gap-3">
                    <div className="text-[10px] text-gray-500 uppercase tracking-widest">Current Weather</div>
                    <WeatherBadge weather={liveTick!.weather} large/>
                    <div className="flex items-center gap-2 flex-wrap justify-center">
                      <RegimeBadge regime={liveTick!.regime as "A"|"B"|"C"|"D"}/>
                      {appliedParams && <div className={`text-[10px] font-bold rounded px-1.5 py-0.5 border ${isGreen?"text-emerald-300 border-emerald-500/30 bg-emerald-500/10":"text-rose-300 border-rose-500/30 bg-rose-500/10"}`}>{isGreen?"ENV ✓":"ENV ✕"}</div>}
                    </div>
                    <div className="text-xl font-black font-mono text-white">{liveTick!.price.toFixed(2)}</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/3 p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] text-gray-400 uppercase">MACD (12,26,9)</span>
                      <span className={`text-xs font-mono font-bold ${liveTick!.macdHist>=0?"text-emerald-400":"text-rose-400"}`}>{liveTick!.macdHist.toFixed(4)}</span>
                    </div>
                    <MACDSparkline history={macdHistory}/>
                    <div className="flex justify-between mt-1 text-[10px] font-mono text-gray-500">
                      <span>Line: {liveTick!.macdLine.toFixed(4)}</span>
                      <span>Sig: {liveTick!.macdSignal.toFixed(4)}</span>
                    </div>
                    <div className="mt-1">{liveTick!.macdRising?<span className="text-[10px] text-emerald-400 font-bold">▲ Expanding</span>:<span className="text-[10px] text-rose-400 font-bold">▼ Contracting</span>}</div>
                  </div>
                </div>

                {/* Centre: SMI + RSI + BB */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-white/3 p-4 space-y-3">
                    <div className="text-[10px] text-gray-400 uppercase">SMI (8,3,3,10)</div>
                    <div className="flex gap-3">
                      {[{label:"K",val:liveTick!.smiK,color:"bg-cyan-500"},{label:"D",val:liveTick!.smiD,color:"bg-violet-500"}].map(s=>(
                        <div key={s.label} className="flex-1 space-y-1">
                          <div className="flex justify-between text-[10px]"><span className="text-gray-500">{s.label}</span><span className={`font-mono font-bold ${s.val>0?"text-emerald-400":"text-rose-400"}`}>{s.val.toFixed(1)}</span></div>
                          <div className="h-1.5 bg-white/10 rounded-full overflow-hidden"><div className={`h-full ${s.color} rounded-full transition-all`} style={{width:`${Math.min(100,((s.val+100)/200)*100)}%`}}/></div>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      {liveTick!.smiCrossUp && <span className="text-[10px] bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 px-2 py-0.5 rounded font-bold">↑ Cross UP</span>}
                      {liveTick!.smiCrossDown && <span className="text-[10px] bg-rose-500/20 border border-rose-500/40 text-rose-300 px-2 py-0.5 rounded font-bold">↓ Cross DOWN</span>}
                      {!liveTick!.smiCrossUp && !liveTick!.smiCrossDown && <span className="text-[10px] text-gray-600">No crossover</span>}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/3 p-4 space-y-3">
                    <GaugeBar label="Tick RSI (7)" value={liveTick!.rsi} min={0} max={100} decimals={1}
                      color={liveTick!.rsi>70?"bg-rose-500":liveTick!.rsi<30?"bg-emerald-500":"bg-cyan-500"}/>
                    <div className="border-t border-white/8 pt-2 space-y-2">
                      <div className="text-[10px] text-gray-400 uppercase">BB Bands (12,EMA)</div>
                      <div className="grid grid-cols-3 gap-1 text-[10px] font-mono text-center">
                        <div><div className="text-gray-600">Lower</div><div className="text-rose-400">{liveTick!.bbLower.toFixed(2)}</div></div>
                        <div><div className="text-gray-600">Mid</div><div className="text-white">{liveTick!.bbMid.toFixed(2)}</div></div>
                        <div><div className="text-gray-600">Upper</div><div className="text-emerald-400">{liveTick!.bbUpper.toFixed(2)}</div></div>
                      </div>
                      <GaugeBar label="BB Spread" value={liveTick!.bbSpread} min={0} max={1} decimals={4} color="bg-amber-500"/>
                    </div>
                  </div>
                </div>

                {/* Right: Evo + Thresholds */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-white/3 p-4 space-y-3">
                    <div className="text-[10px] text-gray-400 uppercase">Evo Indicators</div>
                    <GaugeBar label="Evo RSI (14)" value={liveTick!.evoRSI} min={0} max={100} decimals={1} color={liveTick!.evoRSI>70?"bg-rose-500":liveTick!.evoRSI<30?"bg-emerald-500":"bg-violet-500"}/>
                    <GaugeBar label="Evo ADX (14)" value={liveTick!.evoADX} min={0} max={60} decimals={1} color={liveTick!.evoADX>25?"bg-emerald-500":"bg-gray-500"}
                      highlight={appliedParams?(liveTick!.evoADX>=appliedParams.minADX?"ok":"warn"):null}/>
                    <GaugeBar label="Evo BBWidth" value={liveTick!.evoBBW} min={0} max={3} decimals={3} color={liveTick!.evoBBW<0.6?"bg-amber-500":"bg-cyan-500"}
                      highlight={appliedParams?(liveTick!.evoBBW<=appliedParams.maxBBW?"ok":"warn"):null}/>
                    <GaugeBar label="Strain" value={liveTick!.evoStrain} min={0} max={4} decimals={3} color={liveTick!.evoStrain>2?"bg-rose-500":liveTick!.evoStrain<0.5?"bg-emerald-500":"bg-violet-500"}/>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/3 p-4 space-y-3">
                    <div className="text-[10px] text-gray-400 uppercase">Velocity Shield</div>
                    <GaugeBar label="Intensity" value={liveTick!.intensity} min={0} max={3} decimals={3} color={liveTick!.intensity<1.1?"bg-emerald-500":"bg-rose-500"}
                      highlight={appliedParams?(liveTick!.intensity<appliedParams.intensityCap?"ok":"warn"):null}/>
                    <GaugeBar label="Speed" value={liveTick!.speed} min={0} max={0.5} decimals={5} color="bg-cyan-500"/>
                    <GaugeBar label="SpeedStd" value={liveTick!.speedStd} min={0} max={0.002} decimals={6} color={liveTick!.speedStd<=0.000075?"bg-emerald-500":"bg-rose-500"}
                      highlight={appliedParams?(liveTick!.speedStd<=appliedParams.stabilityCeiling?"ok":"warn"):null}/>
                    {appliedParams && (
                      <div className="border-t border-white/8 pt-2">
                        <div className="text-[10px] text-gray-500 uppercase mb-1.5">Active Thresholds</div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-mono">
                          {([
                            ["Int Cap",  appliedParams.intensityCap.toFixed(2),        liveTick!.intensity<appliedParams.intensityCap],
                            ["Stb Ceil", appliedParams.stabilityCeiling.toFixed(6),    liveTick!.speedStd<=appliedParams.stabilityCeiling],
                            ["Hist Min", appliedParams.explosiveHistMin.toFixed(4),     Math.abs(liveTick!.macdHist)>=appliedParams.explosiveHistMin],
                            ["Min ADX",  appliedParams.minADX.toFixed(1),              liveTick!.evoADX>=appliedParams.minADX],
                            ["Max BBW",  appliedParams.maxBBW.toFixed(3),              liveTick!.evoBBW<=appliedParams.maxBBW],
                          ] as [string,string,boolean][]).map(([k,v,ok]) => (
                            <div key={k} className="flex justify-between gap-1">
                              <span className="text-gray-600">{k}</span>
                              <span className={ok?"text-emerald-400":"text-rose-400"}>{v} {ok?"✓":"✕"}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* ── Evolution Log ──────────────────────────────────────────── */}
              {evoLog.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 text-[10px] text-gray-400 uppercase"><GitBranch className="w-3 h-3 text-violet-400"/> Evolution Log</div>
                    <span className="text-[10px] text-gray-600">{evoLog.length} events</span>
                  </div>
                  <div className="space-y-0.5 max-h-28 overflow-y-auto">
                    {evoLog.map((ev, i) => {
                      const c = { shadow:"text-violet-400",relax:"text-amber-400",tighten:"text-rose-400",seed:"text-cyan-400",apply:"text-emerald-400",seesaw:"text-pink-400",discovery:"text-amber-300" }[ev.type];
                      return (
                        <div key={i} className="flex gap-2 text-[10px] font-mono">
                          <span className="text-gray-600 shrink-0 w-14">{new Date(ev.ts).toLocaleTimeString("en",{hour12:false,hour:"2-digit",minute:"2-digit",second:"2-digit"})}</span>
                          <span className={`uppercase font-bold w-12 shrink-0 ${c}`}>{ev.type}</span>
                          <span className="text-gray-400 truncate">{ev.msg}</span>
                          {ev.wpm!==undefined && <span className="text-cyan-400 shrink-0">{ev.wpm.toFixed(2)} WPM</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ══ RL LAB TAB ════════════════════════════════════════════════════════ */}
      {tab === "lab" && (
        <div className="p-5 space-y-5">
          <div className="rounded-xl border border-violet-500/30 bg-violet-500/8 p-4 text-xs space-y-1 text-gray-300">
            <div className="flex items-center gap-2 text-violet-300 font-bold text-sm mb-2"><FlaskConical className="w-4 h-4"/> RL Lab · Zero-Start + CSV Seeding</div>
            <p><span className="text-white font-bold">Zero-Start:</span> Connect live → brain discovers winning patterns from scratch. CSV is optional for faster seeding.</p>
            <p><span className="text-white font-bold">Discovery scans</span> the 20k vault every 15s, snapshots virtual win conditions and 5+ tick streaks.</p>
            <p><span className="text-white font-bold">WPM Seesaw:</span> Alternates RELAX (if WPM &lt; 1.0) / TIGHTEN (if Win Rate &lt; 100%) until it finds the Peak.</p>
            <p><span className="text-white font-bold">Dynamic DNA:</span> Learns if a threshold depends on market state (e.g., Speed Cap rises when Intensity &gt; 0.8).</p>
          </div>

          <div className="flex gap-3 flex-wrap">
            <button onClick={() => startTraining("csv")} disabled={isTraining||csvRows.length<100}
              className={`flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold border transition-all ${isTraining||csvRows.length<100?"bg-white/5 border-white/10 text-gray-500 cursor-not-allowed":"bg-cyan-500/25 border-cyan-500/50 text-cyan-200 hover:bg-cyan-500/40"}`}>
              {isTraining?<RefreshCw className="w-4 h-4 animate-spin"/>:<Play className="w-4 h-4"/>}
              Seed from CSV {csvRows.length>0&&`(${csvRows.length.toLocaleString()})`}
            </button>
            <button onClick={runSeesaw} disabled={isRunSeesaw||!isLive}
              className={`flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold border transition-all ${isRunSeesaw||!isLive?"bg-white/5 border-white/10 text-gray-500 cursor-not-allowed":"bg-pink-500/25 border-pink-500/50 text-pink-200 hover:bg-pink-500/40"}`}>
              {isRunSeesaw?<RefreshCw className="w-4 h-4 animate-spin"/>:<Target className="w-4 h-4"/>}
              WPM Seesaw Optimizer
            </button>
          </div>

          {(isTraining||rlProgress>0) && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-gray-400"><span>{isTraining?"Evolving…":"Complete"}</span><span>{rlProgress}%</span></div>
              <div className="h-2 bg-white/10 rounded-full overflow-hidden"><div className="h-full bg-gradient-to-r from-violet-500 to-emerald-500 rounded-full transition-all duration-300" style={{width:`${rlProgress}%`}}/></div>
            </div>
          )}

          {seesawResult && (
            <div className={`rounded-xl border p-4 space-y-2 ${seesawResult.peakReached?"border-emerald-500/40 bg-emerald-500/8":"border-pink-500/30 bg-pink-500/5"}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target className={`w-4 h-4 ${seesawResult.peakReached?"text-emerald-400":"text-pink-400"}`}/>
                  <span className={`font-bold text-sm ${seesawResult.peakReached?"text-emerald-300":"text-pink-300"}`}>
                    {seesawResult.peakReached?"PEAK FOUND — Diminishing Returns Detected":"Seesaw In Progress"}
                  </span>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${seesawResult.action==="PEAK"?"border-emerald-500/40 text-emerald-300":"seesawResult.action==='RELAX'"?"border-amber-500/40 text-amber-300":"border-rose-500/40 text-rose-300"}`}>
                  {seesawResult.action}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3 text-[10px] font-mono">
                <div className="text-center"><div className="text-gray-500">WPM</div><div className={`font-bold text-lg ${seesawResult.wpm>=1?"text-emerald-400":"text-amber-400"}`}>{seesawResult.wpm.toFixed(2)}</div></div>
                <div className="text-center"><div className="text-gray-500">Win Rate</div><div className={`font-bold text-lg ${seesawResult.winRate>=80?"text-emerald-400":"text-amber-400"}`}>{seesawResult.winRate.toFixed(1)}%</div></div>
                <div className="text-center"><div className="text-gray-500">Seesaw Iters</div><div className="font-bold text-lg text-white">{seesawResult.iterations}</div></div>
              </div>
            </div>
          )}

          {rlResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[{label:"Best WPM",value:rlResult.best.wpm.toFixed(2),color:"text-cyan-400"},
                  {label:"Win Rate",value:`${rlResult.best.winRate.toFixed(1)}%`,color:rlResult.best.winRate>=60?"text-emerald-400":"text-amber-400"},
                  {label:"Max Streak",value:rlResult.best.maxStreak.toString(),color:rlResult.best.maxStreak>=5?"text-violet-400":"text-white"},
                  {label:"Harmony",value:rlResult.best.harmonyClock?"✓ YES":"NO",color:rlResult.best.harmonyClock?"text-emerald-400":"text-gray-500"},
                ].map(s => <div key={s.label} className="rounded-xl border border-white/10 bg-white/3 p-3 text-center"><div className="text-[10px] text-gray-500 uppercase">{s.label}</div><div className={`text-xl font-black font-mono mt-1 ${s.color}`}>{s.value}</div></div>)}
              </div>
              <div>
                <div className="text-xs text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2"><BarChart2 className="w-3.5 h-3.5"/> Top Results</div>
                <div className="space-y-2">{rlResult.top10.map((r,i) => <RLCard key={i} result={r} rank={i} onApply={applyParams}/>)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ ACTIVE DNA TAB ════════════════════════════════════════════════════ */}
      {tab === "dna" && (
        <div className="p-5 space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <Brain className="w-5 h-5 text-cyan-400"/>
              <div>
                <div className="text-sm font-bold text-white">Active DNA</div>
                <div className="text-[10px] text-gray-500">
                  {dynamicDNA ? `${dynamicDNA.sampleCount} samples · Generated ${new Date(dynamicDNA.generatedAt).toLocaleTimeString()}` : "Awaiting discovery samples"}
                </div>
              </div>
              {dynamicDNA && <LearningModeBadge mode={dynamicDNA.mode}/>}
            </div>
            <div className="flex gap-2">
              <button onClick={exportDNA}
                className="flex items-center gap-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 px-3 py-1.5 text-xs font-bold hover:bg-cyan-500/30 transition-colors">
                <Download className="w-3.5 h-3.5"/> Export Dynamic DNA JSON
              </button>
            </div>
          </div>

          {/* Stats row */}
          {dynamicDNA && (
            <div className="grid grid-cols-3 gap-3">
              {[
                {label:"WPM",value:dynamicDNA.wpm.toFixed(2),color:dynamicDNA.wpm>=1?"text-emerald-400":"text-amber-400"},
                {label:"Win Rate",value:`${dynamicDNA.winRate.toFixed(1)}%`,color:dynamicDNA.winRate>=80?"text-emerald-400":"text-amber-400"},
                {label:"Max Streak",value:dynamicDNA.maxStreak.toString(),color:dynamicDNA.maxStreak>=5?"text-violet-400":"text-white"},
              ].map(s => (
                <div key={s.label} className="rounded-xl border border-white/10 bg-white/3 p-3 text-center">
                  <div className="text-[10px] text-gray-500 uppercase">{s.label}</div>
                  <div className={`text-xl font-black font-mono mt-1 ${s.color}`}>{s.value}</div>
                </div>
              ))}
            </div>
          )}

          {/* Dynamic DNA params grid */}
          {dynamicDNA ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-gray-400 mb-2">
                <Lock className="w-3 h-3 text-gray-500"/> <span className="text-gray-600">Static</span>
                <Unlock className="w-3 h-3 text-violet-400 ml-3"/> <span className="text-violet-400">Dynamic (conditional)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {dynamicDNA.params.map(p => <DNAParamRow key={p.field} param={p}/>)}
              </div>
              {dynamicDNA.params.some(p=>p.type==="dynamic") && (
                <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 p-3 text-xs text-violet-300">
                  <div className="font-bold mb-1 flex items-center gap-1.5"><Unlock className="w-3 h-3"/> Dynamic thresholds discovered</div>
                  <div className="space-y-1 text-violet-400/80">
                    {dynamicDNA.params.filter(p=>p.type==="dynamic").map(p => (
                      <div key={p.field}>· <span className="font-bold text-violet-300">{p.field}</span>: {p.conditionLabel}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : appliedParams ? (
            <div className="space-y-2">
              <div className="text-xs text-gray-500 mb-2">Current applied params (static — awaiting enough samples for dynamic analysis)</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {Object.entries(appliedParams).map(([k,v]) => (
                  <DNAParamRow key={k} param={{ field:k, type:"static", value:v as number }}/>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
              <Brain className="w-10 h-10 text-cyan-400/30 animate-pulse"/>
              <p className="text-sm text-gray-500">Connect live and let the brain collect 50+ win samples</p>
              <p className="text-xs text-gray-600">Dynamic DNA will auto-populate as the engine learns</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
