"use client";
// One WebSocket per tab. Holds the index pills, market state, data-provider label, "something
// changed" version numbers, toasts — and opens the ticker drawer from anywhere.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ChatMessage, IndexQuote, MarketState, ProviderInfo, ServerPush } from "./types";

export type Toast = { id: number; kind: "catalyst" | "alert" | "chat" | "info"; title: string; body: string; symbol?: string; ts: number };

type Live = {
  connected: boolean;
  indices: IndexQuote[];
  state: MarketState | null;
  provider: ProviderInfo | null;
  versions: Record<string, number>;
  toasts: Toast[];
  dismiss: (id: number) => void;
  pushToast: (t: Omit<Toast, "id">) => void;
  ticker: string | null;
  openTicker: (s: string | null) => void;
  onChat: (fn: (m: ChatMessage) => void) => () => void;
};

const Ctx = createContext<Live | null>(null);
export const useLive = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("LiveProvider missing");
  return c;
};

let toastId = 1;

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [indices, setIndices] = useState<IndexQuote[]>([]);
  const [state, setState] = useState<MarketState | null>(null);
  const [provider, setProvider] = useState<ProviderInfo | null>(null);
  const [versions, setVersions] = useState<Record<string, number>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [ticker, setTicker] = useState<string | null>(null);
  const chatFns = useRef(new Set<(m: ChatMessage) => void>());

  const pushToast = useCallback((t: Omit<Toast, "id">) => {
    const id = toastId++;
    setToasts((x) => [...x.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 12_000);
    // a browser notification too, if the user switched them on in Settings
    if (t.kind !== "info" && typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
      try { new Notification(t.title, { body: t.body, icon: "/icon.svg" }); } catch {}
    }
  }, []);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let stop = false;
    let retry = 1000;
    const connect = () => {
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
      ws.onopen = () => { setConnected(true); retry = 1000; };
      ws.onclose = () => {
        setConnected(false);
        if (!stop) setTimeout(connect, (retry = Math.min(retry * 2, 15_000)));
      };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as ServerPush;
        if (m.type === "hello") { setIndices(m.indices); setState(m.state); setProvider(m.provider); setVersions(m.versions); }
        else if (m.type === "indices") setIndices(m.indices);
        else if (m.type === "state") { setState(m.state); setProvider(m.provider); }
        else if (m.type === "version") setVersions((v) => ({ ...v, [m.key]: m.v }));
        else if (m.type === "toast") pushToast({ kind: m.kind, title: m.title, body: m.body, symbol: m.symbol, ts: m.ts });
        else if (m.type === "chat") chatFns.current.forEach((f) => f(m.message));
      };
    };
    connect();
    return () => { stop = true; ws?.close(); };
  }, [pushToast]);

  const value: Live = {
    connected, indices, state, provider, versions, toasts,
    dismiss: (id) => setToasts((x) => x.filter((y) => y.id !== id)),
    pushToast, ticker, openTicker: setTicker,
    onChat: (fn) => { chatFns.current.add(fn); return () => chatFns.current.delete(fn); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
