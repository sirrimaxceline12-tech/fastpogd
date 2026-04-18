
// ── Weather Engine Worker — Zero-Start Evolutionary Brain ─────────────────────
// v3: 20k vault, Discovery Phase, WPM Seesaw, Dynamic DNA, Streak Snapshotting

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

export interface WeatherTick {
  price: number;
  direction: "UP" | "DOWN" | "FLAT";
  macdHist: number; macdLine: number; macdSignal: number; macdRising: boolean;
  smiK: number; smiD: number; smiCrossUp: boolean; smiCrossDown: boolean;
  rsi: number;
  bbMid: number; bbLower: number; bbUpper: number; bbSpread: number;
  evoRSI: number; evoBBW: number; evoStrain: number; evoADX: number;
  regime: "A" | "B" | "C" | "D";
  weather: "BULLISH" | "BEARISH" | "FLAT";
  intensity: number; speed: number; speedStd: number;
}

export interface RLParams {
  intensityCap: number; stabilityCeiling: number; explosiveHistMin: number;
  smiOversold: number; smiOverbought: number;
  rsiCallMin: number; rsiPutMax: number;
  minADX: number; maxBBW: number;
}

export interface RLResult {
  params: RLParams; totalSignals: number; wins: number; losses: number;
  winRate: number; wpm: number; score: number; maxStreak: number;
  harmonyClock: boolean; streakHistory: number[]; durationMinutes: number;
}

export interface RLTrainingResult {
  best: RLResult; top10: RLResult[]; iterations: number;
  csvRows: number; source: "csv" | "live";
}

export type EvolutionStatus = "IDLE" | "STABLE" | "EVOLVING";
export type LearningMode = "DISCOVERY" | "CALIBRATING" | "OPTIMIZED";

export interface ShadowLoopResult {
  status: EvolutionStatus; newParams: RLParams | null; improved: boolean;
  prevScore: number; newScore: number; reason: string; wpm: number;
}

export interface RelaxResult { params: RLParams; relaxedField: string; relaxPct: number; }
export interface TightenResult { params: RLParams; tightenedField: string; }

// ── Snapshot of indicator values at a virtual win moment ─────────────────────
export interface VirtualWinSnapshot {
  price: number; macdHist: number; macdRising: boolean;
  smiK: number; smiD: number; smiCrossUp: boolean; smiCrossDown: boolean;
  rsi: number; evoADX: number; evoBBW: number; evoStrain: number;
  intensity: number; speed: number; speedStd: number;
  weather: "BULLISH" | "BEARISH" | "FLAT"; regime: "A" | "B" | "C" | "D";
  wasStreak: boolean; streakLen: number; signalDir: "BUY" | "SELL";
}

// ── Dynamic DNA param classification ─────────────────────────────────────────
export interface DynamicDNAParam {
  field: string;
  type: "static" | "dynamic";
  value: number;           // base / static value
  // dynamic-only fields:
  conditionField?: string;
  conditionThreshold?: number;
  conditionalValue?: number;
  conditionLabel?: string;
}

export interface DynamicDNA {
  params: DynamicDNAParam[];
  wpm: number; winRate: number; maxStreak: number;
  sampleCount: number; mode: LearningMode;
  generatedAt: string;
}

// ── Seesaw optimization result ────────────────────────────────────────────────
export interface SeesawResult {
  params: RLParams; wpm: number; winRate: number; streakWinRate: number;
  iterations: number; peakReached: boolean; action: "RELAX" | "TIGHTEN" | "PEAK";
  dynamicDNA: DynamicDNA | null;
}

// ── Discovery progress update ─────────────────────────────────────────────────
export interface DiscoveryProgress {
  mode: LearningMode; samples: number; targetSamples: number;
  progress: number; streakSnapshotCount: number;
  wpm: number; winRate: number; params: RLParams;
  latestSnapshot: VirtualWinSnapshot | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTS
// ══════════════════════════════════════════════════════════════════════════════

const MAX_VAULT_SIZE = 20_000;

const BROAD_DISCOVERY_PARAMS: RLParams = {
  intensityCap: 3.0, stabilityCeiling: 0.002,
  explosiveHistMin: 0.00001, smiOversold: -80, smiOverbought: 80,
  rsiCallMin: 20, rsiPutMax: 80, minADX: 0, maxBBW: 3.0,
};

const DEFAULT_PARAMS: RLParams = {
  intensityCap: 1.1, stabilityCeiling: 0.000075,
  explosiveHistMin: 0.0005, smiOversold: -40, smiOverbought: 40,
  rsiCallMin: 40, rsiPutMax: 60, minADX: 10, maxBBW: 0.8,
};

const DISCOVERY_TARGET  = 200;    // samples to reach OPTIMIZED
const CALIBRATING_START = 50;     // samples to leave DISCOVERY

// ══════════════════════════════════════════════════════════════════════════════
// MATH PRIMITIVES
// ══════════════════════════════════════════════════════════════════════════════

function calcEMA(arr: number[], period: number): number[] {
  if (arr.length === 0) return [];
  const k = 2 / (period + 1);
  const out = [arr[0]];
  for (let i = 1; i < arr.length; i++) out.push(arr[i] * k + out[i - 1] * (1 - k));
  return out;
}

function calcRSI(prices: number[], period: number): number[] {
  const rsi = new Array(prices.length).fill(50);
  if (prices.length <= period) return rsi;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = prices[i] - prices[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  let avgGain = gain / period, avgLoss = loss / period;
  rsi[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < prices.length; i++) {
    const d = prices[i] - prices[i - 1];
    avgGain = (avgGain * (period - 1) + (d > 0 ? d : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (d < 0 ? -d : 0)) / period;
    rsi[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return rsi;
}

function calcStdDev(prices: number[], period: number): number[] {
  const res = new Array(prices.length).fill(0);
  for (let i = period - 1; i < prices.length; i++) {
    const slice = prices.slice(i - period + 1, i + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / period;
    const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
    res[i] = Math.sqrt(variance);
  }
  return res;
}

function calcBB(prices: number[], period: number): { mid: number; upper: number; lower: number }[] {
  const emas = calcEMA(prices, period);
  return prices.map((_, i) => {
    if (i < period - 1) return { mid: emas[i], upper: emas[i], lower: emas[i] };
    const slice = prices.slice(i - period + 1, i + 1);
    const variance = slice.reduce((a, b) => a + (b - emas[i]) ** 2, 0) / period;
    const std = Math.sqrt(variance);
    return { mid: emas[i], upper: emas[i] + 2 * std, lower: emas[i] - 2 * std };
  });
}

function calcMACD(prices: number[], fast: number, slow: number, sig: number) {
  const emaFast = calcEMA(prices, fast), emaSlow = calcEMA(prices, slow);
  const macdLine = prices.map((_, i) => emaFast[i] - emaSlow[i]);
  const sigLine = calcEMA(macdLine, sig);
  return prices.map((_, i) => ({ macd: macdLine[i], signal: sigLine[i], hist: macdLine[i] - sigLine[i] }));
}

function calcSMI(prices: number[], lookback: number, s1: number, s2: number, sigPeriod: number) {
  const n = prices.length;
  const raw = new Array(n).fill(0), rawD = new Array(n).fill(0);
  for (let i = lookback - 1; i < n; i++) {
    const slice = prices.slice(i - lookback + 1, i + 1);
    const hh = Math.max(...slice), ll = Math.min(...slice);
    raw[i] = prices[i] - (hh + ll) / 2;
    rawD[i] = (hh - ll) / 2;
  }
  const num2 = calcEMA(calcEMA(raw, s1), s2);
  const den2 = calcEMA(calcEMA(rawD, s1), s2);
  const smiLine = prices.map((_, i) => 100 * (num2[i] / (Math.abs(den2[i]) + 0.0001)));
  const sigLine = calcEMA(smiLine, sigPeriod);
  return prices.map((_, i) => ({ smi: smiLine[i], signal: sigLine[i] }));
}

function calcADX(prices: number[], period: number): number[] {
  const adx = new Array(prices.length).fill(0);
  if (prices.length < period + 1) return adx;
  const trArr = [0], dmPlus = [0], dmMinus = [0];
  for (let i = 1; i < prices.length; i++) {
    trArr.push(Math.abs(prices[i] - prices[i - 1]));
    dmPlus.push(Math.max(prices[i] - prices[i - 1], 0));
    dmMinus.push(Math.max(prices[i - 1] - prices[i], 0));
  }
  let sTR = trArr.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let sP  = dmPlus.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let sM  = dmMinus.slice(1, period + 1).reduce((a, b) => a + b, 0);
  const dxArr = new Array(period).fill(0);
  for (let i = period; i < prices.length; i++) {
    sTR = sTR - sTR / period + trArr[i];
    sP  = sP  - sP  / period + dmPlus[i];
    sM  = sM  - sM  / period + dmMinus[i];
    const diP = sTR === 0 ? 0 : (sP / sTR) * 100;
    const diM = sTR === 0 ? 0 : (sM / sTR) * 100;
    dxArr.push((diP + diM) === 0 ? 0 : (Math.abs(diP - diM) / (diP + diM)) * 100);
  }
  let adxVal = dxArr.slice(period, period * 2).reduce((a, b) => a + b, 0) / period;
  adx[period * 2 - 1] = adxVal;
  for (let i = period * 2; i < prices.length; i++) {
    adxVal = (adxVal * (period - 1) + dxArr[i]) / period;
    adx[i] = adxVal;
  }
  return adx;
}

function detectRegime(rsi: number, bbw: number, strain: number): "A" | "B" | "C" | "D" {
  if (strain > 2.0 && (rsi > 70 || rsi < 30)) return "C";
  if (bbw < 0.6 && rsi >= 42 && rsi <= 58) return "A";
  if (strain < 0.5) return "B";
  return "D";
}

// ══════════════════════════════════════════════════════════════════════════════
// INDICATOR ENGINE
// ══════════════════════════════════════════════════════════════════════════════

function computeAllIndicators(prices: number[]): WeatherTick[] {
  const n = prices.length;
  if (n < 50) return [];
  const rsi7  = calcRSI(prices, 7),  rsi14 = calcRSI(prices, 14);
  const bb12  = calcBB(prices, 12);
  const macd  = calcMACD(prices, 12, 26, 9);
  const smi   = calcSMI(prices, 8, 3, 3, 10);
  const ema10 = calcEMA(prices, 10), std10 = calcStdDev(prices, 10);
  const ema50 = calcEMA(prices, 50), std20 = calcStdDev(prices, 20);
  const adx14 = calcADX(prices, 14);
  const bbw   = ema10.map((e, i) => (e + 2 * std10[i]) - (e - 2 * std10[i]));
  const strain= prices.map((p, i) => Math.abs(p - ema50[i]) / (Math.max(std20[i], 0.0001) * 2));
  const speeds= prices.map((p, i) => i === 0 ? 0 : Math.abs(p - prices[i - 1]));
  const spdStd= calcStdDev(speeds, 20);
  const ticks: WeatherTick[] = [];
  for (let i = 50; i < n; i++) {
    const macdRising  = macd[i].hist > macd[i - 1].hist;
    const smiCrossUp  = smi[i].smi > smi[i].signal && smi[i-1].smi <= smi[i-1].signal;
    const smiCrossDown= smi[i].smi < smi[i].signal && smi[i-1].smi >= smi[i-1].signal;
    const regime = detectRegime(rsi14[i], bbw[i], strain[i]);
    let weather: "BULLISH" | "BEARISH" | "FLAT" = "FLAT";
    if (macd[i].macd > macd[i].signal && macdRising) weather = "BULLISH";
    else if (macd[i].macd < macd[i].signal && !macdRising) weather = "BEARISH";
    ticks.push({
      price: prices[i],
      direction: prices[i] > prices[i-1] ? "UP" : prices[i] < prices[i-1] ? "DOWN" : "FLAT",
      macdHist: macd[i].hist, macdLine: macd[i].macd, macdSignal: macd[i].signal, macdRising,
      smiK: smi[i].smi, smiD: smi[i].signal, smiCrossUp, smiCrossDown,
      rsi: rsi7[i], bbMid: bb12[i].mid, bbLower: bb12[i].lower, bbUpper: bb12[i].upper,
      bbSpread: bb12[i].upper - bb12[i].lower,
      evoRSI: rsi14[i], evoBBW: bbw[i], evoStrain: strain[i], evoADX: adx14[i],
      regime, weather,
      intensity: speeds[i] / (Math.max(spdStd[i], 0.0001) * 3 + 0.0001),
      speed: speeds[i], speedStd: spdStd[i],
    });
  }
  return ticks;
}

// ══════════════════════════════════════════════════════════════════════════════
// CSV ROW TYPE
// ══════════════════════════════════════════════════════════════════════════════

interface CSVRow {
  price: number; intensity: number; speed: number; speedStd: number;
  evoRSI: number; evoADX: number; evoBBW: number;
  regime: string; weather: string;
  macdHist: number; macdRising: boolean;
  smiK: number; smiD: number; smiCrossUp: boolean; smiCrossDown: boolean;
  tradeResult: number | null; timestampMs?: number;
}

// ══════════════════════════════════════════════════════════════════════════════
// WPM-BASED BACKTESTER
// ══════════════════════════════════════════════════════════════════════════════

function runBacktest(rows: CSVRow[], params: RLParams, source: "csv" | "live" = "csv"): RLResult {
  const PENALTY = 10, HARMONY_BONUS = 100;
  let wins = 0, losses = 0, score = 0, maxStreak = 0, currentStreak = 0, totalSignals = 0;
  const streakHistory: number[] = [];
  const firstTs = rows[0]?.timestampMs ?? 0;
  const lastTs  = rows[rows.length - 1]?.timestampMs ?? (rows.length * 1000);
  const durationMs      = lastTs > firstTs ? lastTs - firstTs : rows.length * 1000;
  const durationMinutes = Math.max(durationMs / 60000, 0.1);

  for (let i = 0; i < rows.length - 3; i++) {
    const r = rows[i];
    if (r.intensity >= params.intensityCap) continue;
    if (r.evoADX < params.minADX) continue;
    if (r.evoBBW > params.maxBBW) continue;
    let signalDir: "BUY" | "SELL" | null = null;
    if (r.weather === "BULLISH" && r.smiCrossUp && r.macdHist > params.explosiveHistMin && r.macdRising && r.speedStd <= params.stabilityCeiling) signalDir = "BUY";
    else if (r.weather === "BEARISH" && r.smiCrossDown && r.macdHist < -params.explosiveHistMin && !r.macdRising && r.speedStd <= params.stabilityCeiling) signalDir = "SELL";
    if (!signalDir) continue;
    totalSignals++;
    const future = rows[i + 3];
    const won = signalDir === "BUY" ? future.price > r.price : future.price < r.price;
    if (won) {
      wins++; score++; currentStreak++;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
      if (currentStreak === 5) { score += HARMONY_BONUS; streakHistory.push(5); }
    } else {
      losses--; score -= PENALTY;
      if (currentStreak > 0) streakHistory.push(currentStreak);
      currentStreak = 0;
    }
  }
  const wpm = wins / durationMinutes;
  score += Math.round(wpm * 50);
  return { params, totalSignals, wins, losses: Math.abs(losses), winRate: totalSignals > 0 ? (wins / totalSignals) * 100 : 0, wpm, score, maxStreak, harmonyClock: maxStreak >= 5, streakHistory, durationMinutes };
}

function mutateParams(base: RLParams, strength = 1.0): RLParams {
  const m = (v: number, r: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, v + (Math.random() - 0.5) * r * strength));
  return {
    intensityCap: m(base.intensityCap, 0.2, 0.3, 3.0),
    stabilityCeiling: m(base.stabilityCeiling, 0.00005, 0.00001, 0.002),
    explosiveHistMin: m(base.explosiveHistMin, 0.0002, 0.00001, 0.005),
    smiOversold: m(base.smiOversold, 10, -80, -10),
    smiOverbought: m(base.smiOverbought, 10, 10, 80),
    rsiCallMin: m(base.rsiCallMin, 5, 20, 60),
    rsiPutMax: m(base.rsiPutMax, 5, 40, 80),
    minADX: m(base.minADX, 3, 0, 40),
    maxBBW: m(base.maxBBW, 0.05, 0.1, 3.0),
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// ANTI-STALL / TIGHTEN HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function relaxParams(params: RLParams, step = 0.02): RelaxResult {
  const candidates = [
    { field: "minADX",           direction: "down", score: params.minADX / 40 },
    { field: "stabilityCeiling", direction: "up",   score: 1 - (params.stabilityCeiling / 0.002) },
    { field: "intensityCap",     direction: "up",   score: 1 - (params.intensityCap / 3.0) },
    { field: "explosiveHistMin", direction: "down", score: params.explosiveHistMin / 0.005 },
    { field: "maxBBW",           direction: "up",   score: 1 - (params.maxBBW / 3.0) },
  ] as { field: keyof RLParams; direction: "up" | "down"; score: number }[];
  candidates.sort((a, b) => b.score - a.score);
  const t = candidates[0];
  const newParams = { ...params };
  const val = newParams[t.field] as number;
  (newParams as Record<string, number>)[t.field as string] = parseFloat(
    (t.direction === "up" ? val * (1 + step) : val * (1 - step)).toFixed(8)
  );
  return { params: newParams, relaxedField: t.field as string, relaxPct: step * 100 };
}

function tightenParams(
  params: RLParams,
  tick: { intensity: number; speedStd: number; macdHist: number; evoADX: number; evoBBW: number },
  step = 0.02
): TightenResult {
  const margins = [
    { field: "intensityCap",     margin: params.intensityCap - tick.intensity,       direction: "down" as const },
    { field: "stabilityCeiling", margin: params.stabilityCeiling - tick.speedStd,    direction: "down" as const },
    { field: "explosiveHistMin", margin: Math.abs(tick.macdHist) - params.explosiveHistMin, direction: "up" as const },
    { field: "minADX",           margin: tick.evoADX - params.minADX,               direction: "up" as const },
    { field: "maxBBW",           margin: params.maxBBW - tick.evoBBW,               direction: "down" as const },
  ].filter(m => m.margin >= 0);
  if (margins.length === 0) return { params, tightenedField: "none" };
  margins.sort((a, b) => a.margin - b.margin);
  const t = margins[0];
  const newParams = { ...params };
  const val = (newParams as Record<string, number>)[t.field];
  (newParams as Record<string, number>)[t.field] = parseFloat(
    (t.direction === "up" ? val * (1 + step) : val * (1 - step)).toFixed(8)
  );
  return { params: newParams, tightenedField: t.field };
}

// ══════════════════════════════════════════════════════════════════════════════
// DISCOVERY PHASE — virtual win snapshotting
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Scan the vault of ticks. For every T+3 outcome in the given direction,
 * record a VirtualWinSnapshot. Also identify 5+ consecutive direction streaks
 * and snapshot the indicators at tick 1 of that streak.
 */
function runDiscovery(vault: WeatherTick[], params: RLParams): {
  snapshots: VirtualWinSnapshot[];
  streakSnapshots: VirtualWinSnapshot[];
  stats: { wins: number; losses: number; totalSignals: number; wpm: number; winRate: number };
} {
  const snapshots: VirtualWinSnapshot[] = [];
  const streakSnapshots: VirtualWinSnapshot[] = [];
  let wins = 0, losses = 0, totalSignals = 0;

  // ── Virtual win scan (T+3) ────────────────────────────────────────────────
  for (let i = 0; i < vault.length - 3; i++) {
    const t = vault[i];
    if (t.intensity >= params.intensityCap) continue;
    if (t.evoADX < params.minADX) continue;
    if (t.evoBBW > params.maxBBW) continue;
    let signalDir: "BUY" | "SELL" | null = null;
    if (t.weather === "BULLISH" && t.smiCrossUp && t.macdHist > params.explosiveHistMin && t.macdRising && t.speedStd <= params.stabilityCeiling)
      signalDir = "BUY";
    else if (t.weather === "BEARISH" && t.smiCrossDown && t.macdHist < -params.explosiveHistMin && !t.macdRising && t.speedStd <= params.stabilityCeiling)
      signalDir = "SELL";
    if (!signalDir) continue;
    totalSignals++;
    const future = vault[i + 3];
    const won = signalDir === "BUY" ? future.price > t.price : future.price < t.price;
    if (won) {
      wins++;
      snapshots.push({
        price: t.price, macdHist: t.macdHist, macdRising: t.macdRising,
        smiK: t.smiK, smiD: t.smiD, smiCrossUp: t.smiCrossUp, smiCrossDown: t.smiCrossDown,
        rsi: t.rsi, evoADX: t.evoADX, evoBBW: t.evoBBW, evoStrain: t.evoStrain,
        intensity: t.intensity, speed: t.speed, speedStd: t.speedStd,
        weather: t.weather, regime: t.regime, wasStreak: false, streakLen: 0, signalDir,
      });
    } else {
      losses++;
    }
  }

  // ── 5+ direction streak scan ──────────────────────────────────────────────
  let streakDir = vault[0]?.direction ?? "FLAT";
  let streakStart = 0, streakLen = 1;
  for (let i = 1; i < vault.length; i++) {
    if (vault[i].direction === streakDir && streakDir !== "FLAT") {
      streakLen++;
    } else {
      if (streakLen >= 5) {
        const t = vault[streakStart];
        const signalDir: "BUY" | "SELL" = streakDir === "UP" ? "BUY" : "SELL";
        streakSnapshots.push({
          price: t.price, macdHist: t.macdHist, macdRising: t.macdRising,
          smiK: t.smiK, smiD: t.smiD, smiCrossUp: t.smiCrossUp, smiCrossDown: t.smiCrossDown,
          rsi: t.rsi, evoADX: t.evoADX, evoBBW: t.evoBBW, evoStrain: t.evoStrain,
          intensity: t.intensity, speed: t.speed, speedStd: t.speedStd,
          weather: t.weather, regime: t.regime, wasStreak: true, streakLen, signalDir,
        });
      }
      streakDir = vault[i].direction;
      streakStart = i;
      streakLen = 1;
    }
  }

  const durationMinutes = Math.max(vault.length / 60, 0.1); // ~1 tick/sec
  const wpm = wins / durationMinutes;
  const winRate = totalSignals > 0 ? (wins / totalSignals) * 100 : 0;

  return { snapshots, streakSnapshots, stats: { wins, losses, totalSignals, wpm, winRate } };
}

// ══════════════════════════════════════════════════════════════════════════════
// DYNAMIC DNA BUILDER
// Analyses winning snapshots to determine if each param threshold should be
// static (one value) or dynamic (conditional on another indicator).
// ══════════════════════════════════════════════════════════════════════════════

function buildDynamicDNA(snapshots: VirtualWinSnapshot[], params: RLParams, stats: { wpm: number; winRate: number; maxStreak: number }): DynamicDNA {
  if (snapshots.length < 10) {
    return {
      params: Object.entries(params).map(([k, v]) => ({ field: k, type: "static" as const, value: v as number })),
      wpm: stats.wpm, winRate: stats.winRate, maxStreak: stats.maxStreak,
      sampleCount: snapshots.length, mode: "DISCOVERY", generatedAt: new Date().toISOString(),
    };
  }

  const paramDNA: DynamicDNAParam[] = [];

  // Helper: compute percentile of array
  const pct = (arr: number[], p: number) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.max(0, Math.floor(s.length * p / 100) - 1)];
  };

  // For each param, determine recommended value from snapshots and check
  // if it should be dynamic (conditioned on intensity level)
  const medianIntensity = pct(snapshots.map(s => s.intensity), 50);

  const fields: Array<{ param: keyof RLParams; conditionField: keyof VirtualWinSnapshot; direction: "cap" | "floor" }> = [
    { param: "intensityCap",     conditionField: "intensity",  direction: "cap"   },
    { param: "stabilityCeiling", conditionField: "speedStd",   direction: "cap"   },
    { param: "explosiveHistMin", conditionField: "macdHist",   direction: "floor" },
    { param: "minADX",           conditionField: "evoADX",     direction: "floor" },
    { param: "maxBBW",           conditionField: "evoBBW",     direction: "cap"   },
  ];

  for (const f of fields) {
    const vals = snapshots.map(s => Math.abs(s[f.conditionField] as number));
    const base = f.direction === "cap" ? pct(vals, 85) : pct(vals, 20);

    // Split by intensity (above/below median) and compare
    const loSamples = snapshots.filter(s => s.intensity <= medianIntensity);
    const hiSamples = snapshots.filter(s => s.intensity >  medianIntensity);

    if (loSamples.length >= 5 && hiSamples.length >= 5) {
      const loVals = loSamples.map(s => Math.abs(s[f.conditionField] as number));
      const hiVals = hiSamples.map(s => Math.abs(s[f.conditionField] as number));
      const loBase = f.direction === "cap" ? pct(loVals, 85) : pct(loVals, 20);
      const hiBase = f.direction === "cap" ? pct(hiVals, 85) : pct(hiVals, 20);
      const relDiff = Math.abs(loBase - hiBase) / (base + 0.0000001);

      if (relDiff > 0.15) {
        // More than 15% difference → dynamic threshold
        paramDNA.push({
          field: f.param, type: "dynamic", value: loBase,
          conditionField: "intensity",
          conditionThreshold: parseFloat(medianIntensity.toFixed(4)),
          conditionalValue: hiBase,
          conditionLabel: `If Intensity > ${medianIntensity.toFixed(2)}, use ${hiBase.toFixed(6)}`,
        });
        continue;
      }
    }

    paramDNA.push({ field: f.param, type: "static", value: base });
  }

  // Add remaining params as static
  const coveredParams = new Set(paramDNA.map(p => p.field));
  for (const [k, v] of Object.entries(params)) {
    if (!coveredParams.has(k)) paramDNA.push({ field: k, type: "static", value: v as number });
  }

  const mode: LearningMode = snapshots.length >= DISCOVERY_TARGET ? "OPTIMIZED" : snapshots.length >= CALIBRATING_START ? "CALIBRATING" : "DISCOVERY";

  return {
    params: paramDNA,
    wpm: stats.wpm, winRate: stats.winRate, maxStreak: stats.maxStreak,
    sampleCount: snapshots.length, mode, generatedAt: new Date().toISOString(),
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// WPM SEESAW OPTIMIZER
// Alternates RELAX (WPM < 1.0) and TIGHTEN (WinRate < 100%) until peak.
// ══════════════════════════════════════════════════════════════════════════════

function runSeesaw(vault: WeatherTick[], startParams: RLParams, snapshots: VirtualWinSnapshot[]): SeesawResult {
  let params = { ...startParams };
  const rows: CSVRow[] = vault.map((t, i) => ({
    price: t.price, intensity: t.intensity, speed: t.speed, speedStd: t.speedStd,
    evoRSI: t.evoRSI, evoADX: t.evoADX, evoBBW: t.evoBBW,
    regime: t.regime, weather: t.weather,
    macdHist: t.macdHist, macdRising: t.macdRising,
    smiK: t.smiK, smiD: t.smiD, smiCrossUp: t.smiCrossUp, smiCrossDown: t.smiCrossDown,
    tradeResult: null, timestampMs: i * 1000,
  }));

  let iteration = 0;
  const MAX_SEESAW = 60;
  let lastAction: "RELAX" | "TIGHTEN" | "PEAK" = "RELAX";
  let prevWpm = -1, peakReached = false;
  let best = runBacktest(rows, params, "live");

  // Identify a "loss tick" for tighten direction
  const lossTick = { intensity: 0.8, speedStd: 0.00005, macdHist: 0.0003, evoADX: 12, evoBBW: 0.5 };

  while (iteration < MAX_SEESAW) {
    const result = runBacktest(rows, params, "live");
    const wpm = result.wpm;
    const winRate = result.winRate;
    // 5-streak win rate: proportion of streaks that reach 5
    const streakWinRate = result.maxStreak >= 5 ? 100 : (result.maxStreak / 5) * 100;

    if (wpm >= 1.0 && streakWinRate >= 80) {
      // Check if further relaxation causes diminishing returns
      const relaxed = relaxParams(params, 0.02);
      const relaxResult = runBacktest(rows, relaxed.params, "live");
      if (relaxResult.winRate < winRate || relaxResult.wpm < wpm * 0.9) {
        // Diminishing returns — this IS the peak
        lastAction = "PEAK";
        peakReached = true;
        if (result.score > best.score) best = result;
        break;
      }
    }

    if (Math.abs(wpm - prevWpm) < 0.001 && iteration > 5) {
      // Stagnated — exit
      lastAction = "PEAK";
      peakReached = true;
      break;
    }
    prevWpm = wpm;

    if (wpm < 1.0) {
      // Need more trades — relax
      const r = relaxParams(params, 0.02);
      params = r.params;
      lastAction = "RELAX";
    } else if (streakWinRate < 80) {
      // Win rate too low — tighten
      const r = tightenParams(params, lossTick, 0.02);
      params = r.params;
      lastAction = "TIGHTEN";
    } else {
      lastAction = "PEAK";
      peakReached = true;
      break;
    }

    if (result.score > best.score) best = result;
    iteration++;
  }

  const finalResult = runBacktest(rows, params, "live");
  const dynamicDNA = snapshots.length >= 20
    ? buildDynamicDNA(snapshots, params, { wpm: finalResult.wpm, winRate: finalResult.winRate, maxStreak: finalResult.maxStreak })
    : null;

  return {
    params,
    wpm: finalResult.wpm, winRate: finalResult.winRate,
    streakWinRate: finalResult.maxStreak >= 5 ? 100 : (finalResult.maxStreak / 5) * 100,
    iterations: iteration, peakReached,
    action: lastAction, dynamicDNA,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// SHADOW LOOP
// ══════════════════════════════════════════════════════════════════════════════

function ticksToRows(ticks: WeatherTick[]): CSVRow[] {
  return ticks.map((t, i) => ({
    price: t.price, intensity: t.intensity, speed: t.speed, speedStd: t.speedStd,
    evoRSI: t.evoRSI, evoADX: t.evoADX, evoBBW: t.evoBBW,
    regime: t.regime, weather: t.weather,
    macdHist: t.macdHist, macdRising: t.macdRising,
    smiK: t.smiK, smiD: t.smiD, smiCrossUp: t.smiCrossUp, smiCrossDown: t.smiCrossDown,
    tradeResult: null, timestampMs: i * 1000,
  }));
}

// ══════════════════════════════════════════════════════════════════════════════
// WORKER STATE (persists between messages)
// ══════════════════════════════════════════════════════════════════════════════

/** Ring buffer for 20k ticks — low-GC approach */
const vault: WeatherTick[] = [];

function addToVault(tick: WeatherTick) {
  vault.push(tick);
  if (vault.length > MAX_VAULT_SIZE) vault.shift();
}

function addManyToVault(ticks: WeatherTick[]) {
  for (const t of ticks) {
    vault.push(t);
    if (vault.length > MAX_VAULT_SIZE) vault.shift();
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// MESSAGE HANDLER
// ══════════════════════════════════════════════════════════════════════════════

self.onmessage = (e: MessageEvent) => {
  const { type, data } = e.data;

  // ── Live tick computation → also adds to vault ───────────────────────────
  if (type === "compute_ticks") {
    const { prices } = data as { prices: number[] };
    const ticks = computeAllIndicators(prices);
    if (ticks.length > 0) addManyToVault(ticks);
    self.postMessage({ type: "ticks_result", data: ticks });
  }

  if (type === "compute_live") {
    const { prices } = data as { prices: number[] };
    if (prices.length < 50) return;
    const ticks = computeAllIndicators(prices);
    if (ticks.length > 0) {
      const latest = ticks[ticks.length - 1];
      addToVault(latest);
      self.postMessage({ type: "live_tick", data: latest });
      self.postMessage({ type: "vault_size", data: { size: vault.length, max: MAX_VAULT_SIZE } });
    }
  }

  // ── Full RL training (CSV or live) ───────────────────────────────────────
  if (type === "run_rl") {
    const { rows, iterations, source = "csv" } = data as { rows: CSVRow[]; iterations: number; source?: "csv" | "live" };
    let best = runBacktest(rows, DEFAULT_PARAMS, source);
    const pool: RLResult[] = [best];
    for (let iter = 0; iter < iterations; iter++) {
      const parent = pool[Math.floor(Math.random() * Math.min(pool.length, 5))];
      const result = runBacktest(rows, mutateParams(parent.params), source);
      pool.push(result);
      pool.sort((a, b) => b.score - a.score);
      if (pool.length > 50) pool.length = 50;
      if (result.score > best.score) best = result;
      if (iter % 100 === 0) self.postMessage({ type: "rl_progress", data: { iter, best, total: iterations } });
    }
    self.postMessage({ type: "rl_result", data: { best, top10: pool.slice(0, 10), iterations, csvRows: rows.length, source } as RLTrainingResult });
  }

  // ── Discovery phase — scan vault for virtual wins & streaks ──────────────
  if (type === "run_discovery") {
    const { params } = data as { params?: RLParams };
    const useParams = params ?? BROAD_DISCOVERY_PARAMS;
    const vaultCopy = [...vault];
    if (vaultCopy.length < 60) {
      self.postMessage({
        type: "discovery_progress",
        data: { mode: "DISCOVERY", samples: 0, targetSamples: DISCOVERY_TARGET, progress: 0, streakSnapshotCount: 0, wpm: 0, winRate: 0, params: useParams, latestSnapshot: null } as DiscoveryProgress,
      });
      return;
    }
    const { snapshots, streakSnapshots, stats } = runDiscovery(vaultCopy, useParams);
    const mode: LearningMode = snapshots.length >= DISCOVERY_TARGET ? "OPTIMIZED" : snapshots.length >= CALIBRATING_START ? "CALIBRATING" : "DISCOVERY";
    self.postMessage({
      type: "discovery_progress",
      data: {
        mode, samples: snapshots.length, targetSamples: DISCOVERY_TARGET,
        progress: Math.min(100, (snapshots.length / DISCOVERY_TARGET) * 100),
        streakSnapshotCount: streakSnapshots.length,
        wpm: stats.wpm, winRate: stats.winRate, params: useParams,
        latestSnapshot: snapshots[snapshots.length - 1] ?? null,
      } as DiscoveryProgress,
    });

    // If calibrating or optimized, also send snapshots for dynamic DNA
    if (mode !== "DISCOVERY") {
      self.postMessage({ type: "snapshots_ready", data: { snapshots, streakSnapshots, stats, mode } });
    }
  }

  // ── Seesaw optimizer — find WPM ≥ 1.0 with ≥ 80% streak win rate ────────
  if (type === "run_seesaw") {
    const { currentParams, snapshots } = data as { currentParams: RLParams; snapshots?: VirtualWinSnapshot[] };
    const vaultCopy = [...vault];
    if (vaultCopy.length < 60) {
      self.postMessage({ type: "seesaw_result", data: null });
      return;
    }
    const result = runSeesaw(vaultCopy, currentParams, snapshots ?? []);
    self.postMessage({ type: "seesaw_result", data: result as SeesawResult });
  }

  // ── Shadow loop — 30s fast RL on vault ───────────────────────────────────
  if (type === "run_shadow_rl") {
    const { currentParams, currentScore } = data as { liveTicks?: WeatherTick[]; currentParams: RLParams; currentScore: number };
    const vaultCopy = [...vault];
    if (vaultCopy.length < 60) {
      self.postMessage({ type: "shadow_result", data: { status: "IDLE", newParams: null, improved: false, prevScore: currentScore, newScore: 0, reason: "Insufficient vault", wpm: 0 } as ShadowLoopResult });
      return;
    }
    const rows = ticksToRows(vaultCopy);
    let best = runBacktest(rows, currentParams, "live");
    const pool: RLResult[] = [best];
    for (let iter = 0; iter < 200; iter++) {
      const parent = pool[Math.floor(Math.random() * Math.min(pool.length, 5))];
      const result = runBacktest(rows, mutateParams(parent.params, 0.5), "live");
      pool.push(result);
      pool.sort((a, b) => b.score - a.score);
      if (pool.length > 20) pool.length = 20;
      if (result.score > best.score) best = result;
    }
    const improved = best.score > currentScore + 5;
    self.postMessage({
      type: "shadow_result",
      data: {
        status: improved ? "EVOLVING" : "STABLE",
        newParams: improved ? best.params : null,
        improved, prevScore: currentScore, newScore: best.score,
        reason: improved ? `Better DNA found: WPM ${best.wpm.toFixed(2)}` : `Optimal (score ${currentScore})`,
        wpm: best.wpm,
      } as ShadowLoopResult,
    });
  }

  // ── Anti-stall relax ─────────────────────────────────────────────────────
  if (type === "relax_params") {
    const { params, stepPct = 2 } = data as { params: RLParams; stepPct?: number };
    self.postMessage({ type: "relax_result", data: relaxParams(params, stepPct / 100) });
  }

  // ── Tighten on loss ───────────────────────────────────────────────────────
  if (type === "tighten_params") {
    const { params, tick, stepPct = 2 } = data as { params: RLParams; tick: { intensity: number; speedStd: number; macdHist: number; evoADX: number; evoBBW: number }; stepPct?: number };
    self.postMessage({ type: "tighten_result", data: tightenParams(params, tick, stepPct / 100) });
  }

  // ── Build dynamic DNA on demand ───────────────────────────────────────────
  if (type === "build_dynamic_dna") {
    const { snapshots, params, stats } = data as { snapshots: VirtualWinSnapshot[]; params: RLParams; stats: { wpm: number; winRate: number; maxStreak: number } };
    self.postMessage({ type: "dynamic_dna_result", data: buildDynamicDNA(snapshots, params, stats) });
  }
};
