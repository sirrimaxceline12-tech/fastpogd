import { useState, useRef, useCallback } from "react";
import {
  Upload,
  WifiOff,
  RefreshCw,
  Trash2,
  Radio,
  ChevronDown,
} from "lucide-react";

const DERIV_WS_URL = "wss://ws.derivws.com/websockets/v3?app_id=1089";
const MAX_TICKS = 2000;

const DERIV_SYMBOLS: { label: string; value: string }[] = [
  { label: "Step Index 100 (stpRNG)", value: "stpRNG" },
  { label: "Volatility 100 Index (R_100)", value: "R_100" },
  { label: "Volatility 75 Index (R_75)", value: "R_75" },
  { label: "Volatility 50 Index (R_50)", value: "R_50" },
  { label: "Volatility 25 Index (R_25)", value: "R_25" },
  { label: "Volatility 10 Index (R_10)", value: "R_10" },
  { label: "Volatility 100 (1s) (1HZ100V)", value: "1HZ100V" },
];

interface Props {
  onCSVLoad: (text: string) => void;
  onAddTick: (price: number) => void;
  onClear: () => void;
  totalTicks: number;
  isProcessing: boolean;
}

type WsStatus = "idle" | "connecting" | "connected" | "error";

interface WsLogEntry {
  ts: number;
  type: "tick" | "error" | "info" | "raw";
  msg: string;
}

export function DataInput({
  onCSVLoad,
  onAddTick,
  onClear,
  totalTicks,
  isProcessing,
}: Props) {
  const [mode, setMode] = useState<"csv" | "realtime">("csv");
  const [wsUrl, setWsUrl] = useState(DERIV_WS_URL);
  const [symbol, setSymbol] = useState("stpRNG");
  const [wsStatus, setWsStatus] = useState<WsStatus>("idle");
  const [wsTickCount, setWsTickCount] = useState(0);
  const [wsLog, setWsLog] = useState<WsLogEntry[]>([]);
  const [manualPrice, setManualPrice] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const livePricesRef = useRef<number[]>([]);

  const pushLog = useCallback((type: WsLogEntry["type"], msg: string) => {
    setWsLog((prev) => [{ ts: Date.now(), type, msg }, ...prev].slice(0, 6));
  }, []);

  const handleFile = useCallback(
    (file: File) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = e.target?.result as string;
        if (text) onCSVLoad(text);
      };
      reader.readAsText(file);
    },
    [onCSVLoad],
  );

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const connectLive = () => {
    if (wsRef.current) {
      wsRef.current.close();
    }
    setWsStatus("connecting");
    setWsTickCount(0);
    setWsLog([]);
    livePricesRef.current = [];

    try {
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        setWsStatus("connected");
        const subMsg = { ticks: symbol, subscribe: 1 };
        ws.send(JSON.stringify(subMsg));
        pushLog("info", `Subscribed to ${symbol}`);
      };

      ws.onclose = (ev) => {
        setWsStatus("idle");
        wsRef.current = null;
        if (ev.code !== 1000) {
          pushLog(
            "error",
            `Closed: code ${ev.code} — ${ev.reason || "no reason"}`,
          );
        }
      };

      ws.onerror = () => {
        setWsStatus("error");
        wsRef.current = null;
        pushLog("error", "WebSocket connection failed");
      };

      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data as string);

          // Deriv API-level error
          if (data.error) {
            pushLog(
              "error",
              `Deriv error [${data.error.code}]: ${data.error.message}`,
            );
            return;
          }

          const msgType: string = data.msg_type ?? "";

          if (msgType === "tick" && data.tick?.quote !== undefined) {
            const price = data.tick.quote as number;

            livePricesRef.current.push(price);
            if (livePricesRef.current.length > MAX_TICKS) {
              livePricesRef.current.shift();
            }

            setWsTickCount((n) => n + 1);
            onAddTick(price);

            // Log every 50th tick so the log doesn't flood
            if (livePricesRef.current.length % 50 === 0) {
              pushLog(
                "tick",
                `#${livePricesRef.current.length} price=${price}`,
              );
            }
          } else if (msgType === "tick_history") {
            pushLog("info", "tick_history received (not tick stream)");
          } else if (msgType !== "") {
            pushLog("raw", `msg_type=${msgType}`);
          }
        } catch {
          pushLog("error", "Failed to parse message");
        }
      };

      wsRef.current = ws;
    } catch (err) {
      setWsStatus("error");
      pushLog("error", String(err));
    }
  };

  const disconnectWS = () => {
    wsRef.current?.close(1000, "user disconnect");
    wsRef.current = null;
    setWsStatus("idle");
  };

  const addManualTick = () => {
    const p = parseFloat(manualPrice);
    if (!isNaN(p)) {
      onAddTick(p);
      setManualPrice("");
    }
  };

  const statusColors: Record<WsStatus, string> = {
    connected:
      "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
    connecting: "bg-yellow-500/10 text-yellow-400 border border-yellow-500/20",
    error: "bg-rose-500/10 text-rose-400 border border-rose-500/20",
    idle: "bg-white/5 text-gray-500 border border-white/10",
  };
  const statusLabel: Record<WsStatus, string> = {
    connected: `● Live — ${symbol} streaming`,
    connecting: "⟳ Handshaking…",
    error: "✕ Connection failed",
    idle: "○ Disconnected",
  };

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-cyan-400 tracking-wider uppercase">
          Data Input
        </h3>
        <div className="flex items-center gap-2">
          {isProcessing && (
            <div className="flex items-center gap-1.5 text-xs text-yellow-400">
              <RefreshCw className="w-3 h-3 animate-spin" />
              Processing
            </div>
          )}
          {totalTicks > 0 && (
            <span className="text-xs text-gray-400 font-mono">
              {totalTicks.toLocaleString()} ticks
            </span>
          )}
          {totalTicks > 0 && (
            <button
              onClick={onClear}
              className="text-gray-500 hover:text-rose-400 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-1 mb-4 rounded-lg bg-white/5 p-1">
        <button
          className={`flex-1 rounded py-1.5 text-xs font-semibold transition-all ${mode === "csv" ? "bg-cyan-500/30 text-cyan-300 border border-cyan-500/40" : "text-gray-400 hover:text-gray-200"}`}
          onClick={() => setMode("csv")}
        >
          CSV Upload
        </button>
        <button
          className={`flex-1 rounded py-1.5 text-xs font-semibold transition-all ${mode === "realtime" ? "bg-cyan-500/30 text-cyan-300 border border-cyan-500/40" : "text-gray-400 hover:text-gray-200"}`}
          onClick={() => setMode("realtime")}
        >
          Live Stream
        </button>
      </div>

      {mode === "csv" && (
        <div className="space-y-3">
          <div
            className={`rounded-lg border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center p-6 gap-2
              ${dragOver ? "border-cyan-400 bg-cyan-500/10" : "border-white/15 bg-white/3 hover:border-white/30 hover:bg-white/5"}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
          >
            <Upload
              className={`w-6 h-6 ${dragOver ? "text-cyan-400" : "text-gray-500"}`}
            />
            <div className="text-sm text-gray-400 text-center">
              <span className="text-cyan-400 font-medium">Click to upload</span>{" "}
              or drag &amp; drop
            </div>
            <div className="text-xs text-gray-500">
              CSV with TICK rows (price in column 3)
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) =>
              e.target.files?.[0] && handleFile(e.target.files[0])
            }
          />
        </div>
      )}

      {mode === "realtime" && (
        <div className="space-y-3">
          {/* Symbol picker */}
          <div>
            <div className="text-xs text-gray-400 mb-1">Instrument</div>
            <div className="relative">
              <select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                disabled={wsStatus === "connected" || wsStatus === "connecting"}
                className="w-full appearance-none rounded-lg bg-white/8 border border-white/15 text-white px-3 py-2 text-xs focus:outline-none focus:border-cyan-500/50 font-mono pr-8 disabled:opacity-50"
              >
                {DERIV_SYMBOLS.map((s) => (
                  <option key={s.value} value={s.value} className="bg-gray-900">
                    {s.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {/* WS URL */}
          <div>
            <div className="text-xs text-gray-400 mb-1">WebSocket URL</div>
            <input
              value={wsUrl}
              onChange={(e) => setWsUrl(e.target.value)}
              placeholder="wss://ws.deriv.com/websockets/v3?app_id=1089"
              disabled={wsStatus === "connected" || wsStatus === "connecting"}
              className="w-full rounded-lg bg-white/8 border border-white/15 text-white placeholder-gray-500 px-3 py-2 text-xs focus:outline-none focus:border-cyan-500/50 font-mono disabled:opacity-50"
            />
          </div>

          {wsStatus !== "connected" ? (
            <button
              onClick={connectLive}
              disabled={wsStatus === "connecting"}
              className="w-full rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-3 py-2.5 text-sm font-bold hover:bg-emerald-500/30 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Radio className="w-4 h-4 animate-pulse" />
              {wsStatus === "connecting" ? "Connecting…" : "Connect Live"}
            </button>
          ) : (
            <button
              onClick={disconnectWS}
              className="w-full rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/40 px-3 py-2.5 text-sm font-bold hover:bg-rose-500/30 transition-colors flex items-center justify-center gap-2"
            >
              <WifiOff className="w-4 h-4" />
              Disconnect
            </button>
          )}

          {/* Status row */}
          <div
            className={`text-xs px-3 py-2 rounded-lg font-mono flex items-center justify-between ${statusColors[wsStatus]}`}
          >
            <span>{statusLabel[wsStatus]}</span>
            {wsStatus === "connected" && wsTickCount > 0 && (
              <span className="font-semibold">
                {wsTickCount.toLocaleString()} ticks
              </span>
            )}
          </div>

          {/* Live message log */}
          {wsLog.length > 0 && (
            <div className="rounded-lg bg-black/30 border border-white/8 p-2 space-y-0.5 max-h-32 overflow-y-auto">
              {wsLog.map((entry, i) => (
                <div
                  key={i}
                  className={`text-[10px] font-mono flex gap-1.5 ${
                    entry.type === "error"
                      ? "text-rose-400"
                      : entry.type === "tick"
                        ? "text-emerald-400"
                        : entry.type === "info"
                          ? "text-cyan-400"
                          : "text-gray-400"
                  }`}
                >
                  <span className="text-gray-600 shrink-0">
                    {new Date(entry.ts).toLocaleTimeString("en", {
                      hour12: false,
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                  <span>{entry.msg}</span>
                </div>
              ))}
            </div>
          )}

          {/* Manual injection */}
          <div className="border-t border-white/10 pt-3">
            <div className="text-xs text-gray-400 mb-2">
              Manual tick injection
            </div>
            <div className="flex gap-2">
              <input
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addManualTick()}
                placeholder="e.g. 7940.50"
                className="flex-1 rounded-lg bg-white/8 border border-white/15 text-white placeholder-gray-500 px-3 py-2 text-sm focus:outline-none focus:border-cyan-500/50"
              />
              <button
                onClick={addManualTick}
                className="rounded-lg bg-violet-500/20 text-violet-300 border border-violet-500/40 px-3 py-2 text-xs font-semibold hover:bg-violet-500/30 transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
