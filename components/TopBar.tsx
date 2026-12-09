"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Clock, Menu } from "lucide-react";
import { titleFor } from "@/lib/nav";
import { useLive } from "@/lib/live";
import { etClock, marketStateAt, MARKET_STATE_LABEL, type MarketState } from "@/lib/market-time";
import { SearchBar } from "./SearchBar";
import { AlertsBell } from "./AlertsBell";

const STATE_DOT: Record<MarketState, string> = { open: "bg-up", pre: "bg-warn", after: "bg-info", closed: "bg-faint" };

function IndexPill({ symbol, price, pct }: { symbol: string; price?: number | null; pct?: number | null }) {
  const has = price != null && pct != null;
  return (
    <div className="flex shrink-0 items-center gap-2 rounded-full border border-line px-3 py-1 text-[12px]">
      <span className="text-muted">{symbol}</span>
      <span className="num font-semibold">{price != null ? `$${price.toFixed(2)}` : "—"}</span>
      <span className={clsx("num", !has ? "text-faint" : pct! >= 0 ? "text-up" : "text-down")}>{has ? `${pct! >= 0 ? "+" : ""}${pct!.toFixed(2)}%` : "—"}</span>
    </div>
  );
}

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname();
  const live = useLive();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  // the server's exchange calendar wins (holidays, half days); the local clock is the fallback
  const state: MarketState = live.state ?? (now ? marketStateAt(now) : "closed");
  const q = (s: string) => live.indices.find((i) => i.s === s);
  const p = live.provider;

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-panel px-4 py-3 lg:px-5">
      <button className="text-muted lg:hidden" onClick={onMenu} aria-label="Open menu"><Menu size={20} /></button>
      <h1 className="text-[18px] font-medium tracking-tight">{titleFor(pathname)}</h1>
      <div className="order-last flex w-full gap-2 overflow-x-auto md:order-none md:w-auto">
        {["SPY", "QQQ", "IWM"].map((s) => <IndexPill key={s} symbol={s} price={q(s)?.price} pct={q(s)?.chg} />)}
      </div>
      <div className="ml-auto flex items-center gap-3">
        <div className="hidden sm:block"><SearchBar /></div>
        <AlertsBell />
        <div className="hidden flex-col items-end leading-tight md:flex">
          <div className="flex items-center gap-1.5 text-[12px] text-muted">
            <span className={clsx("h-2 w-2 rounded-full", STATE_DOT[state])} />
            {MARKET_STATE_LABEL[state]}
          </div>
          <div className="text-[9px] text-faint" title={p?.message}>
            data: {p ? `${p.name} · ${p.name === "none" ? "not connected" : p.priceMode === "real-time" && p.volumeMode === "real-time" ? "real-time" : `live price · volume as of ${p.dataAsOf ? new Date(p.dataAsOf).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) : "…"}`}` : "connecting…"}
            {!live.connected && " · reconnecting"}
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[12px] text-muted">
          <Clock size={14} />
          <span className="num text-fg">{now ? etClock(now) : "--:--:--"}</span>
          <span>ET</span>
        </div>
      </div>
    </header>
  );
}
