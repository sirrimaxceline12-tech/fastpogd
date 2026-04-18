
import { useState, useEffect, useRef, useCallback } from "react";
import type { DNAResult } from "../workers/dnaWorker";

export type { DNAResult };

const MAX_LIVE_TICKS = 2000;

interface UseDNAOptions {
  windowSize: number;
}

interface UseDNAReturn {
  result: DNAResult | null;
  isProcessing: boolean;
  totalTicks: number;
  loadCSV: (text: string) => void;
  addTick: (price: number) => void;
  clearData: () => void;
  prices: number[];
  lastTickPrice: number | null;
  isLive: boolean;
}

export function useDNA({ windowSize }: UseDNAOptions): UseDNAReturn {
  const [result, setResult] = useState<DNAResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [prices, setPrices] = useState<number[]>([]);
  const [lastTickPrice, setLastTickPrice] = useState<number | null>(null);
  const [isLive, setIsLive] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(false);
  const latestPricesRef = useRef<number[]>([]);
  const lastComputedLengthRef = useRef(0);
  const windowSizeRef = useRef(windowSize);
  const isLiveRef = useRef(false);

  const triggerCompute = useCallback((p: number[]) => {
    if (!workerRef.current) return;
    setIsProcessing(true);
    pendingRef.current = true;
    lastComputedLengthRef.current = p.length;
    workerRef.current.postMessage({
      type: "compute",
      prices: p,
      windowSize: windowSizeRef.current,
    });
  }, []);

  useEffect(() => {
    const worker = new Worker(
      new URL("../workers/dnaWorker.ts", import.meta.url),
      { type: "module" }
    );

    worker.onmessage = (e) => {
      const { type, data } = e.data;
      if (type === "result") {
        setResult(data);
        setIsProcessing(false);
        pendingRef.current = false;

        // If new ticks arrived while the worker was busy, recompute immediately
        const currentLength = latestPricesRef.current.length;
        if (currentLength > lastComputedLengthRef.current) {
          triggerCompute(latestPricesRef.current);
        }
      } else if (type === "error") {
        console.error("[dnaWorker] computation error:", data);
        setIsProcessing(false);
        pendingRef.current = false;
      }
    };

    worker.onerror = (err) => {
      console.error("[dnaWorker] worker crashed:", err.message, err.filename, err.lineno);
      setIsProcessing(false);
      pendingRef.current = false;
    };

    workerRef.current = worker;
    return () => { worker.terminate(); };
  }, [triggerCompute]);

  useEffect(() => {
    windowSizeRef.current = windowSize;
    if (latestPricesRef.current.length > 0) {
      triggerCompute(latestPricesRef.current);
    }
  }, [windowSize, triggerCompute]);

  const loadCSV = useCallback((text: string) => {
    const lines = text.trim().split("\n");
    const extracted: number[] = [];

    for (const line of lines) {
      const cols = line.split(",");
      if (cols[0] === "TICK" || cols[0]?.trim() === "TICK") {
        const priceStr = cols[2]?.trim();
        if (priceStr) {
          const p = parseFloat(priceStr);
          if (!isNaN(p)) extracted.push(p);
        }
      }
    }

    if (extracted.length > 0) {
      isLiveRef.current = false;
      setIsLive(false);
      latestPricesRef.current = extracted;
      setPrices(extracted);
      setLastTickPrice(extracted[extracted.length - 1]);
      triggerCompute(extracted);
    }
  }, [triggerCompute]);

  const addTick = useCallback((price: number) => {
    // Cap live buffer to prevent memory growth
    const prev = latestPricesRef.current;
    const next = prev.length >= MAX_LIVE_TICKS
      ? [...prev.slice(1), price]
      : [...prev, price];

    latestPricesRef.current = next;
    setPrices(next);
    setLastTickPrice(price);

    if (!isLiveRef.current) {
      isLiveRef.current = true;
      setIsLive(true);
    }

    // Only dispatch to worker if it's not already working;
    // the onmessage handler will re-trigger if ticks arrived during compute
    if (!pendingRef.current) {
      triggerCompute(next);
    }
  }, [triggerCompute]);

  const clearData = useCallback(() => {
    latestPricesRef.current = [];
    lastComputedLengthRef.current = 0;
    isLiveRef.current = false;
    setPrices([]);
    setResult(null);
    setIsProcessing(false);
    setLastTickPrice(null);
    setIsLive(false);
    pendingRef.current = false;
  }, []);

  return {
    result,
    isProcessing,
    totalTicks: prices.length,
    loadCSV,
    addTick,
    clearData,
    prices,
    lastTickPrice,
    isLive,
  };
}
