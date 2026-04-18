
import { useState, useCallback } from "react";
import { Upload, FileJson, AlertTriangle, CheckCircle, XCircle, ArrowRight } from "lucide-react";
import type { PatternEntry, RegimeAtlas } from "../workers/dnaWorker";

// ── Bucket sizes match the worker exactly; STR uses 0.25 steps ───────────────
const RSI_STEP = 2;
const BBW_STEP = 0.05;
const STR_STEP = 0.25;

function rsiBucket(v: number) { return Math.round(v / RSI_STEP) * RSI_STEP; }
function bbwBucket(v: number) { return parseFloat((Math.round(v / BBW_STEP) * BBW_STEP).toFixed(3)); }
function strBucket(v: number) { return parseFloat((Math.round(v / STR_STEP) * STR_STEP).toFixed(3)); }

// Sign: +1, -1, or 0 (neutral if tiny)
function sign(v: number, eps = 0.0001): 1 | -1 | 0 {
  if (Math.abs(v) < eps) return 0;
  return v > 0 ? 1 : -1;
}

interface AtlasFile {
  version: string;
  generatedAt: string;
  regimeAtlas: RegimeAtlas;
}

interface BucketConflict {
  regime:    string;
  sequence:  string;
  action:    "CALL" | "PUT";
  rsiBkt:    number;
  bbwBkt:    number;
  strBkt:    number;
  successes: PatternEntry[];
  fails:     PatternEntry[];          // already filtered: only those whose direction matches success
}

const REGIME_META: Record<string, { color: string; label: string }> = {
  Regime_A: { color: "text-cyan-300",   label: "A · Squeeze" },
  Regime_B: { color: "text-violet-300", label: "B · Trend"   },
  Regime_C: { color: "text-amber-300",  label: "C · Snap"    },
  Regime_D: { color: "text-gray-400",   label: "D · Noise"   },
};

function SeqLetters({ seq }: { seq: string }) {
  return (
    <span className="font-mono font-black text-[13px] tracking-widest">
      {seq.split("").map((c, i) => (
        <span key={i} className={c === "U" ? "text-emerald-400" : "text-rose-400"}>{c}</span>
      ))}
    </span>
  );
}

function Delta({ delta, dp }: { delta: number; dp: number }) {
  const s = sign(delta);
  if (s === 0) return <span className="text-gray-600 text-[9px] font-mono">±0</span>;
  const color = s > 0 ? "text-cyan-400" : "text-rose-400";
  return <span className={`text-[9px] font-mono font-bold ${color}`}>{s > 0 ? "+" : ""}{delta.toFixed(dp)}</span>;
}

function Range({ lo, hi, dp }: { lo: number; hi: number; dp: number }) {
  if (Math.abs(hi - lo) < 0.00001)
    return <span className="text-[9px] font-mono text-gray-600">[{lo.toFixed(dp)}]</span>;
  return (
    <span className="text-[9px] font-mono text-gray-500">
      [{lo.toFixed(dp)}–{hi.toFixed(dp)}]
    </span>
  );
}

function EntryRow({ entry, status }: { entry: PatternEntry; status: "SUCCESS" | "FAIL" }) {
  const ok  = status === "SUCCESS";
  const cnt = ok ? entry.successCount : entry.failCount;
  const dRsi = entry.hitState.rsi    - entry.startState.rsi;
  const dBbw = entry.hitState.bbw    - entry.startState.bbw;
  const dStr = entry.hitState.strain - entry.startState.strain;

  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-1.5 rounded-lg text-[11px] font-mono ${
      ok ? "bg-emerald-500/8 border border-emerald-500/20"
         : "bg-rose-500/8   border border-rose-500/20"
    }`}>

      {/* label */}
      <span className={`flex items-center gap-1 font-bold w-[4.5rem] shrink-0 ${ok ? "text-emerald-400" : "text-rose-400"}`}>
        {ok ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
        {status}
      </span>

      {/* count */}
      <span className={`font-bold px-1.5 py-0.5 rounded border text-[10px] shrink-0 ${
        ok ? "text-emerald-300 bg-emerald-500/15 border-emerald-500/30"
           : "text-rose-300   bg-rose-500/15    border-rose-500/30"
      }`}>{cnt}×</span>

      {/* RSI: value · range · delta */}
      <span className="text-gray-500 shrink-0">RSI</span>
      <span className="text-white font-bold">{entry.hitState.rsi.toFixed(1)}</span>
      <Range lo={Math.min(entry.startState.rsi, entry.hitState.rsi)} hi={Math.max(entry.startState.rsi, entry.hitState.rsi)} dp={1} />
      <Delta delta={dRsi} dp={1} />

      {/* BBW */}
      <span className="text-gray-500 shrink-0">BBW</span>
      <span className="text-white font-bold">{entry.hitState.bbw.toFixed(4)}</span>
      <Range lo={Math.min(entry.startState.bbw, entry.hitState.bbw)} hi={Math.max(entry.startState.bbw, entry.hitState.bbw)} dp={4} />
      <Delta delta={dBbw} dp={4} />

      {/* STR */}
      <span className="text-gray-500 shrink-0">STR</span>
      <span className="text-white font-bold">{entry.hitState.strain.toFixed(4)}</span>
      <Range lo={Math.min(entry.startState.strain, entry.hitState.strain)} hi={Math.max(entry.startState.strain, entry.hitState.strain)} dp={4} />
      <Delta delta={dStr} dp={4} />

      {/* extension (success only) */}
      {ok && (
        <>
          <span className="text-gray-500 shrink-0">ext</span>
          <span className="text-amber-300 font-bold">{entry.avgExtension.toFixed(1)}t</span>
        </>
      )}
    </div>
  );
}

function parseAtlas(raw: unknown): AtlasFile | null {
  try {
    const obj = raw as Record<string, unknown>;
    if (!obj.regimeAtlas || typeof obj.regimeAtlas !== "object") return null;
    return obj as AtlasFile;
  } catch { return null; }
}

/**
 * For a set of SUCCESS entries, compute the consensus delta sign per indicator.
 * Returns 0 if the average delta is too small to be directional.
 */
function consensusSigns(successes: PatternEntry[]) {
  if (successes.length === 0) return { rsi: 0 as 0, bbw: 0 as 0, str: 0 as 0 };

  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;

  const avgRsi = avg(successes.map(e => e.hitState.rsi    - e.startState.rsi));
  const avgBbw = avg(successes.map(e => e.hitState.bbw    - e.startState.bbw));
  const avgStr = avg(successes.map(e => e.hitState.strain - e.startState.strain));

  // Thresholds: if avg delta is tiny, treat as neutral (0) so we don't spuriously eliminate
  return {
    rsi: sign(avgRsi, 0.3),    // < 0.3 RSI points = neutral
    bbw: sign(avgBbw, 0.003),  // < 0.003 BBW = neutral
    str: sign(avgStr, 0.05),   // < 0.05 STR = neutral
  };
}

/**
 * Returns true if this FAIL entry's delta directions conflict with the success consensus.
 * Conflict = any non-neutral indicator in success has the OPPOSITE sign in the fail.
 */
function isOppositeDirection(
  entry: PatternEntry,
  cs: { rsi: 1 | -1 | 0; bbw: 1 | -1 | 0; str: 1 | -1 | 0 }
): boolean {
  const dRsi = entry.hitState.rsi    - entry.startState.rsi;
  const dBbw = entry.hitState.bbw    - entry.startState.bbw;
  const dStr = entry.hitState.strain - entry.startState.strain;

  if (cs.rsi !== 0 && sign(dRsi, 0.3)   === -cs.rsi) return true;
  if (cs.bbw !== 0 && sign(dBbw, 0.003) === -cs.bbw) return true;
  if (cs.str !== 0 && sign(dStr, 0.05)  === -cs.str) return true;
  return false;
}

function buildConflicts(atlas: RegimeAtlas): BucketConflict[] {
  const conflicts: BucketConflict[] = [];

  for (const [regime, data] of Object.entries(atlas)) {
    const all = data.allPatterns ?? [];

    const byBucket = new Map<string, { successes: PatternEntry[]; fails: PatternEntry[] }>();

    for (const entry of all) {
      const rb  = rsiBucket(entry.hitState.rsi);
      const bb  = bbwBucket(entry.hitState.bbw);
      const sb  = strBucket(entry.hitState.strain);
      const key = `${entry.sequence}::${entry.action}::${rb}::${bb}::${sb}`;
      if (!byBucket.has(key)) byBucket.set(key, { successes: [], fails: [] });
      const slot = byBucket.get(key)!;
      if (entry.status === "SUCCESS") slot.successes.push(entry);
      else                            slot.fails.push(entry);
    }

    for (const [key, slot] of byBucket.entries()) {
      if (slot.successes.length === 0 || slot.fails.length === 0) continue;

      const cs = consensusSigns(slot.successes);

      // Eliminate FAIL entries whose indicator direction contradicts the success consensus
      const filteredFails = slot.fails.filter(e => !isOppositeDirection(e, cs));
      if (filteredFails.length === 0) continue; // all fails eliminated — no real conflict

      const [sequence, action, rbStr, bbStr, sbStr] = key.split("::");
      conflicts.push({
        regime,
        sequence,
        action: action as "CALL" | "PUT",
        rsiBkt: parseFloat(rbStr),
        bbwBkt: parseFloat(bbStr),
        strBkt: parseFloat(sbStr),
        successes: slot.successes.sort((a, b) => b.successCount - a.successCount),
        fails:     filteredFails.sort((a, b) => b.failCount - a.failCount),
      });
    }
  }

  conflicts.sort((a, b) => {
    const tot = (g: BucketConflict) =>
      g.successes.reduce((s, e) => s + e.successCount, 0) +
      g.fails.reduce((s, e) => s + e.failCount, 0);
    return tot(b) - tot(a);
  });

  return conflicts;
}

export function AtlasConflictViewer() {
  const [conflicts, setConflicts] = useState<BucketConflict[] | null>(null);
  const [fileName,  setFileName]  = useState<string | null>(null);
  const [error,     setError]     = useState<string | null>(null);
  const [stats,     setStats]     = useState<{ totalPatterns: number; conflicts: number } | null>(null);

  const handleFile = useCallback((file: File) => {
    setError(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json  = JSON.parse(e.target?.result as string);
        const atlas = parseAtlas(json);
        if (!atlas) { setError("Not a valid strategy-atlas JSON."); return; }

        let totalPatterns = 0;
        for (const d of Object.values(atlas.regimeAtlas))
          totalPatterns += (d.allPatterns ?? []).length;

        const groups = buildConflicts(atlas.regimeAtlas);
        setConflicts(groups);
        setStats({ totalPatterns, conflicts: groups.length });
      } catch {
        setError("Failed to parse JSON — make sure it's a valid strategy-atlas file.");
      }
    };
    reader.readAsText(file);
  }, []);

  const onInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm overflow-hidden">

      {/* ── Header ── */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8">
        <div>
          <h3 className="text-sm font-bold text-amber-400 tracking-wider uppercase">Atlas Conflict Viewer</h3>
          <p className="text-[10px] text-gray-500 mt-0.5">
            {stats
              ? `${stats.totalPatterns} patterns · ${stats.conflicts} unresolvable conflict${stats.conflicts !== 1 ? "s" : ""} (same zone, same indicator direction, still mixed outcomes)`
              : "Upload a strategy-atlas JSON to find presequences with identical indicator conditions and direction that gave both SUCCESS and FAIL"}
          </p>
        </div>
        {fileName && (
          <span className="text-[10px] text-gray-500 font-mono truncate max-w-48">{fileName}</span>
        )}
      </div>

      {/* ── Upload zone ── */}
      <div className="px-4 pt-4 pb-3">
        <label
          htmlFor="atlas-upload"
          onDrop={onDrop}
          onDragOver={(e) => e.preventDefault()}
          className="flex items-center gap-3 px-4 py-3 rounded-lg border border-dashed border-white/20 hover:border-amber-500/40 hover:bg-amber-500/5 cursor-pointer transition-colors group"
        >
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 group-hover:bg-amber-500/25 transition-colors">
            {fileName ? <FileJson className="w-4 h-4 text-amber-400" /> : <Upload className="w-4 h-4 text-amber-400" />}
          </div>
          <div>
            <div className="text-[11px] font-bold text-amber-300 group-hover:text-amber-200 transition-colors">
              {fileName ? "Upload a different file" : "Click or drag to upload strategy-atlas.json"}
            </div>
            <div className="text-[10px] text-gray-600 mt-0.5">Exported from the Pattern Evolution Atlas</div>
          </div>
          <input id="atlas-upload" type="file" accept=".json" className="hidden" onChange={onInputChange} />
        </label>

        {error && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-rose-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {error}
          </div>
        )}
      </div>

      {/* ── Results ── */}
      {conflicts !== null && (
        <div className="px-4 pb-4">
          {conflicts.length === 0 ? (
            <div className="py-8 text-center text-sm">
              <CheckCircle className="w-8 h-8 mx-auto mb-2 text-emerald-500/50" />
              <div className="text-emerald-400 font-bold">No unresolvable conflicts</div>
              <div className="text-gray-500 text-[11px] mt-1 max-w-sm mx-auto">
                All failures that share the same bucket zone move in the opposite indicator direction from successes — they can be distinguished and filtered at trade time.
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {conflicts.map((g, gi) => {
                const totalSuccess = g.successes.reduce((s, e) => s + e.successCount, 0);
                const totalFail    = g.fails.reduce((s, e) => s + e.failCount, 0);
                const total        = totalSuccess + totalFail;
                const winPct       = total > 0 ? Math.round((totalSuccess / total) * 100) : 0;
                const regimeMeta   = REGIME_META[g.regime] ?? { color: "text-gray-400", label: g.regime };

                return (
                  <div key={gi} className="rounded-lg border border-orange-500/25 bg-orange-500/5 overflow-hidden">
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-orange-500/15 bg-orange-500/5">
                      <SeqLetters seq={g.sequence} />
                      <span className={`font-bold text-[10px] px-1.5 py-0.5 rounded border ${
                        g.action === "CALL"
                          ? "text-emerald-300 bg-emerald-500/15 border-emerald-500/30"
                          : "text-rose-300 bg-rose-500/15 border-rose-500/30"
                      }`}>{g.action}</span>
                      <span className={`text-[10px] font-mono font-bold ${regimeMeta.color}`}>{regimeMeta.label}</span>
                      <span className="flex items-center gap-1 text-[10px] font-mono bg-orange-500/15 border border-orange-500/30 rounded px-2 py-0.5 text-orange-300 flex-wrap">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>RSI <b>{g.rsiBkt - RSI_STEP / 2}–{g.rsiBkt + RSI_STEP / 2}</b></span>
                        <span className="text-orange-600">·</span>
                        <span>BBW <b>{(g.bbwBkt - BBW_STEP / 2).toFixed(3)}–{(g.bbwBkt + BBW_STEP / 2).toFixed(3)}</b></span>
                        <span className="text-orange-600">·</span>
                        <span>STR <b>{(g.strBkt - STR_STEP / 2).toFixed(3)}–{(g.strBkt + STR_STEP / 2).toFixed(3)}</b></span>
                      </span>
                      <span className="ml-auto flex items-center gap-1.5 text-[10px] font-mono">
                        <span className="text-emerald-400 font-bold">{totalSuccess}✓</span>
                        <ArrowRight className="w-3 h-3 text-gray-600" />
                        <span className="text-rose-400 font-bold">{totalFail}✗</span>
                        <span className={`font-bold ml-1 ${winPct >= 50 ? "text-cyan-400" : "text-orange-400"}`}>
                          {winPct}% win
                        </span>
                      </span>
                    </div>
                    <div className="px-3 py-2 space-y-1">
                      {g.successes.map((e, si) => <EntryRow key={`s${si}`} entry={e} status="SUCCESS" />)}
                      {g.fails.map((e, fi)     => <EntryRow key={`f${fi}`} entry={e} status="FAIL"    />)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Legend ── */}
      <div className="px-4 py-2 border-t border-white/8 text-[9px] text-gray-600 flex flex-wrap gap-3">
        <span><span className="text-orange-400">Zone</span> = RSI ±{RSI_STEP/2} · BBW ±{(BBW_STEP/2).toFixed(3)} · STR ±{(STR_STEP/2).toFixed(3)}</span>
        <span>[min–max] = observed range across occurrences · <span className="text-cyan-400">+Δ</span>/<span className="text-rose-400">−Δ</span> = change from startState</span>
        <span>Fails with opposite indicator direction from success are auto-excluded</span>
      </div>
    </div>
  );
}
