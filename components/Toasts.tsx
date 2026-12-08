"use client";
import { X } from "lucide-react";
import { useLive } from "@/lib/live";
import { etTime, ago } from "@/lib/format";

/** bottom-right popups: catalyst news on watchlist names, price alerts, Community alerts */
export function Toasts() {
  const { toasts, dismiss, openTicker } = useLive();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[300px] flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto rounded-xl border border-line bg-panel p-3 shadow-2xl">
          <div className="mb-1 flex items-center gap-2">
            <span className="num font-semibold">{t.symbol || t.title}</span>
            <span className="rounded border border-accent/40 bg-accent/15 px-1.5 text-[9px] font-bold uppercase text-accent">
              {t.kind === "catalyst" ? "Catalyst" : t.kind === "alert" ? "Price alert" : t.kind === "chat" ? "Community" : "Info"}
            </span>
            <button onClick={() => dismiss(t.id)} className="ml-auto text-faint hover:text-fg" aria-label="Dismiss"><X size={13} /></button>
          </div>
          <div className="line-clamp-3 text-[12px] leading-snug text-muted">{t.body}</div>
          <div className="mt-2 flex items-center justify-between">
            <span className="num text-[11px] text-fg">{etTime(t.ts)} <span className="text-faint">{ago(t.ts)}</span></span>
            {t.symbol && (
              <button onClick={() => { openTicker(t.symbol!); dismiss(t.id); }} className="rounded-md bg-accent/20 px-2 py-1 text-[11px] font-semibold text-accent">
                Open {t.symbol} →
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
