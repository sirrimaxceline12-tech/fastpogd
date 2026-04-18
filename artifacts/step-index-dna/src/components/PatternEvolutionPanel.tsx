
import { useEffect, useRef, useCallback, Fragment } from "react";
import { Download, ArrowRight } from "lucide-react";
import type { EvolutionaryState, PatternEntry, RegimeAtlas } from "../workers/dnaWorker";

interface Props { data: EvolutionaryState; }

// ── Constants ────────────────────────────────────────────────────────────────

const STORAGE_KEY = "dna_regime_atlas_v3";
const REGIMES = ["A", "B", "C", "D"] as const;
type RegimeLetter = typeof REGIMES[number];

const REGIME_META: Record<RegimeLetter, { full: string; short: string; color: string; bg: string }> = {
  A: { full: "Compression Squeeze", short: "Squeeze",   color: "text-cyan-300",   bg: "bg-cyan-500/6"   },
  B: { full: "Sliding Trend",        short: "Trend",     color: "text-violet-300", bg: "bg-violet-500/6" },
  C: { full: "Mean Rev Snap",        short: "Snap",      color: "text-amber-300",  bg: "bg-amber-500/6"  },
  D: { full: "Brownian Noise",       short: "Noise",     color: "text-gray-400",   bg: "bg-white/2"      },
};

// ── Persistence helpers ──────────────────────────────────────────────────────

function loadAtlas(): RegimeAtlas {
  try { const r = localStorage.getItem(STORAGE_KEY); if (r) return JSON.parse(r); } catch {}
  return {};
}
function saveAtlas(a: RegimeAtlas) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(a)); } catch {}
}

/** Merge stored + fresh atlases; prefer entry with more hits for same line key */
function mergeAtlases(stored: RegimeAtlas, fresh: RegimeAtlas): RegimeAtlas {
  const result: RegimeAtlas = {};
  const allRks = new Set([...Object.keys(stored), ...Object.keys(fresh)]);
  for (const rk of allRks) {
    const s = stored[rk]; const f = fresh[rk];
    if (!s) { result[rk] = f; continue; }
    if (!f) { result[rk] = s; continue; }

    const byKey = new Map<string, PatternEntry>();
    const upsert = (e: PatternEntry) => {
      const k = `${e.sequence}::${e.action}::${e.status}::${e.hitState.rsi.toFixed(0)}::${e.hitState.bbw.toFixed(3)}`;
      const prev = byKey.get(k);
      const hits = e.successCount + e.failCount;
      if (!prev || hits > (prev.successCount + prev.failCount)) byKey.set(k, e);
    };
    (s.allPatterns ?? []).forEach(upsert);
    (f.allPatterns ?? []).forEach(upsert);

    const all = [...byKey.values()];
    const success = all.filter(e => e.status === "SUCCESS").sort((a, b) => b.successCount - a.successCount);
    const fail    = all.filter(e => e.status === "FAIL").sort((a, b) => b.failCount - a.failCount);
    result[rk] = {
      elitePatterns: success.filter(e => e.isElite),
      allPatterns:   [...success, ...fail],
    };
  }
  return result;
}

// ── Column helpers ───────────────────────────────────────────────────────────

/** Each of the 8 columns is an independent sorted list of PatternEntries */
function buildColumns(atlas: RegimeAtlas) {
  const cols: Record<string, PatternEntry[]> = {};
  for (const r of REGIMES) {
    const rk = `Regime_${r}`;
    const all = atlas[rk]?.allPatterns ?? [];
    cols[`${rk}_S`] = all.filter(e => e.status === "SUCCESS").sort((a, b) => b.successCount - a.successCount);
    cols[`${rk}_F`] = all.filter(e => e.status === "FAIL").sort((a, b) => b.failCount - a.failCount);
  }
  return cols;
}

// ── Cell sub-components ──────────────────────────────────────────────────────

function SeqLetters({ seq }: { seq: string }) {
  return (
    <span className="font-mono font-black text-[11px] tracking-widest leading-none">
      {seq.split("").map((c, i) => (
        <span key={i} className={c === "U" ? "text-emerald-400" : "text-rose-400"}>{c}</span>
      ))}
    </span>
  );
}

function Mig({ a, b, dp, warn = false }: { a: number; b: number; dp: number; warn?: boolean }) {
  const d = b - a;
  const dc = warn ? "text-orange-400" : d > 0 ? "text-cyan-400" : d < 0 ? "text-violet-400" : "text-gray-500";
  return (
    <span className="flex items-center gap-0.5 font-mono text-[9px] whitespace-nowrap">
      <span className="text-gray-500">{a.toFixed(dp)}</span>
      <ArrowRight className="w-2 h-2 text-gray-600 shrink-0" />
      <span className={dc}>{b.toFixed(dp)}</span>
    </span>
  );
}

function SuccessCell({ e, active }: { e: PatternEntry; active: boolean }) {
  return (
    <td className={`px-2 py-1 border border-white/6 whitespace-nowrap text-[9px] font-mono ${
      active ? "bg-emerald-500/10 border-l-2 border-l-emerald-500/40" : "bg-emerald-500/4"
    }`}>
      <span className="inline-flex items-center gap-1.5">
        <SeqLetters seq={e.sequence} />
        <span className="font-bold px-1 rounded border text-emerald-300 bg-emerald-500/15 border-emerald-500/30 leading-none">{e.action}</span>
        {e.isElite && <span className="font-bold px-1 rounded border text-yellow-300 bg-yellow-500/20 border-yellow-500/30 leading-none">E</span>}
        <span className="text-emerald-400 font-bold">{e.successCount}×</span>
        <span className="text-gray-600">R</span><Mig a={e.startState.rsi} b={e.hitState.rsi} dp={0} />
        <span className="text-gray-600">B</span><Mig a={e.startState.bbw} b={e.hitState.bbw} dp={4} />
        <span className="text-amber-300">{e.avgExtension.toFixed(1)}t</span>
      </span>
    </td>
  );
}

function FailCell({ e, active }: { e: PatternEntry; active: boolean }) {
  const trap = Math.abs(e.hitState.rsi - e.startState.rsi) > 15
            || Math.abs(e.hitState.bbw - e.startState.bbw) > 0.15;
  return (
    <td className={`px-2 py-1 border border-white/6 border-r border-white/12 whitespace-nowrap text-[9px] font-mono ${
      active
        ? trap ? "bg-orange-500/8 border-l-2 border-l-orange-500/40" : "bg-rose-500/8 border-l-2 border-l-rose-500/30"
        : trap ? "bg-orange-500/5" : "bg-rose-500/4"
    }`}>
      <span className="inline-flex items-center gap-1.5">
        <SeqLetters seq={e.sequence} />
        <span className="font-bold px-1 rounded border text-rose-300 bg-rose-500/15 border-rose-500/30 leading-none">{e.action}</span>
        {trap && <span className="font-bold px-1 rounded border text-orange-300 bg-orange-500/20 border-orange-500/30 leading-none">TRAP</span>}
        <span className="text-rose-400 font-bold">{e.failCount}×</span>
        <span className="text-gray-600">R</span><Mig a={e.startState.rsi} b={e.hitState.rsi} dp={0} warn={Math.abs(e.hitState.rsi - e.startState.rsi) > 15} />
        <span className="text-gray-600">B</span><Mig a={e.startState.bbw} b={e.hitState.bbw} dp={4} warn={Math.abs(e.hitState.bbw - e.startState.bbw) > 0.15} />
      </span>
    </td>
  );
}

function EmptyCell({ divider = false }: { divider?: boolean }) {
  return (
    <td className={`px-2 py-1 border border-white/4 bg-transparent text-center ${divider ? "border-r border-white/12" : ""}`}>
      <span className="text-gray-800 text-[9px] font-mono">—</span>
    </td>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export function PatternEvolutionPanel({ data }: Props) {
  const { regimeAtlas, activeRegime, globalConfig, physicsMetrics,
          generatedAt, version, persistenceRatio } = data;

  // ── Persist & merge ───────────────────────────────────────────────────────
  const mergedRef = useRef<RegimeAtlas>(loadAtlas());

  useEffect(() => {
    if (Object.keys(regimeAtlas).length > 0) {
      mergedRef.current = mergeAtlases(mergedRef.current, regimeAtlas);
      saveAtlas(mergedRef.current);
    }
  }, [regimeAtlas]);

  const displayAtlas = Object.keys(regimeAtlas).length > 0
    ? mergedRef.current
    : loadAtlas();

  const cols  = buildColumns(displayAtlas);
  const maxRows = Math.max(...Object.values(cols).map(c => c.length), 0);

  const totalS = REGIMES.reduce((s, r) => s + (cols[`Regime_${r}_S`]?.length ?? 0), 0);
  const totalF = REGIMES.reduce((s, r) => s + (cols[`Regime_${r}_F`]?.length ?? 0), 0);
  const totalElite = Object.values(displayAtlas).reduce((s, r) => s + r.elitePatterns.length, 0);

  const handleDownload = useCallback(() => {
    const json = JSON.stringify({ version, generatedAt, activeRegime, persistenceRatio, regimeAtlas: displayAtlas, globalConfig }, null, 2);
    const url  = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a    = Object.assign(document.createElement("a"), { href: url, download: "strategy-atlas.json" });
    a.click(); URL.revokeObjectURL(url);
  }, [displayAtlas, activeRegime, persistenceRatio, globalConfig, generatedAt, version]);

  const handleClear = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    mergedRef.current = {};
  }, []);

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm overflow-hidden">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8">
        <div>
          <h3 className="text-sm font-bold text-cyan-400 tracking-wider uppercase">Pattern Evolution Atlas</h3>
          <p className="text-[10px] text-gray-500 mt-0.5">
            {maxRows === 0 ? "No data yet — upload a CSV to begin" :
              `${totalS} wins · ${totalF} fails · ${totalElite} elite · persisted`}
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10px]">
          <span className="text-gray-600 font-mono hidden md:inline">
            RSI <span className="text-cyan-300">{physicsMetrics.rsi.toFixed(0)}</span>
            {" · "}BBW <span className="text-amber-300">{physicsMetrics.bbw.toFixed(4)}</span>
            {" · "}Str <span className="text-violet-300">{physicsMetrics.strain.toFixed(4)}</span>
          </span>
          <button onClick={handleClear}
            className="text-gray-600 hover:text-rose-400 border border-white/10 hover:border-rose-500/30 px-2 py-1 rounded transition-colors">
            Clear
          </button>
          <button onClick={handleDownload}
            className="flex items-center gap-1.5 rounded-lg bg-violet-500/20 text-violet-300 border border-violet-500/40 px-3 py-1.5 font-bold hover:bg-violet-500/30 transition-colors">
            <Download className="w-3 h-3" /> Export
          </button>
        </div>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="overflow-x-auto">
        <table className="border-collapse text-[9px]" style={{ tableLayout: "auto", width: "max-content", minWidth: "100%" }}>
          <thead>
            {/* ── Row 1: Regime group labels ─────────────────────────── */}
            <tr className="border-b border-white/10">
              {REGIMES.map(r => (
                <th key={r} colSpan={2}
                  className={`px-2 py-1.5 text-center border-r border-white/12 ${REGIME_META[r].bg}`}>
                  <span className={`font-bold text-[10px] uppercase tracking-wider ${REGIME_META[r].color}`}>
                    Regime {r}
                  </span>
                  <span className="block text-[8.5px] text-gray-500 font-normal">{REGIME_META[r].full}</span>
                </th>
              ))}
            </tr>
            {/* ── Row 2: SUCCESS / FAIL sub-headers ──────────────────── */}
            <tr className="border-b border-white/10">
              {REGIMES.map(r => (
                <Fragment key={r}>
                  <th className={`px-1.5 py-1 text-[9px] font-bold text-emerald-500 uppercase tracking-wider border border-white/6 ${REGIME_META[r].bg}`}>
                    ✓ SUCCESS
                  </th>
                  <th className={`px-1.5 py-1 text-[9px] font-bold text-rose-500 uppercase tracking-wider border border-white/6 border-r border-white/12 ${REGIME_META[r].bg}`}>
                    ✗ FAIL
                  </th>
                </Fragment>
              ))}
            </tr>
          </thead>

          <tbody>
            {maxRows === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-gray-600">
                  No confirmed patterns yet — needs 50+ ticks and Confirmation Cross events
                </td>
              </tr>
            ) : (
              Array.from({ length: maxRows }, (_, ri) => (
                <tr key={ri} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${ri % 2 === 1 ? "bg-white/1" : ""}`}>
                  {REGIMES.map(r => {
                    const rk  = `Regime_${r}`;
                    const isAct = activeRegime === r;
                    const se  = cols[`${rk}_S`][ri];
                    const fe  = cols[`${rk}_F`][ri];
                    return (
                      <Fragment key={r}>
                        {se ? <SuccessCell e={se} active={isAct} /> : <EmptyCell />}
                        {fe ? <FailCell e={fe} active={isAct} /> : <EmptyCell divider />}
                      </Fragment>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ── Legend ─────────────────────────────────────────────────────────── */}
      <div className="px-4 py-2 border-t border-white/8 flex flex-wrap gap-3 text-[9px] text-gray-600">
        <span>Migration = T-10 → T-5 · arrow color: <span className="text-cyan-400">↑RSI</span> <span className="text-violet-400">↓RSI</span></span>
        <span><span className="text-yellow-400">E</span> = Elite ≥5 hits · <span className="text-amber-300">Xt</span> = avg extension ticks</span>
        <span><span className="text-orange-400">TRAP</span> = overextended migration (RSI &gt;15 or BBW &gt;0.15)</span>
        <span className="ml-auto">Active regime columns <span className="text-emerald-400">highlighted</span></span>
      </div>
    </div>
  );
}
