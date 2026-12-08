"use client";
import { useState } from "react";
import clsx from "clsx";
import { Bell, Trash2 } from "lucide-react";
import { useApi, post } from "@/lib/api";
import { useSettings } from "@/lib/settings";
import type { PriceAlert } from "@/lib/types";
import { ago } from "@/lib/format";

export function AlertsBell() {
  const [open, setOpen] = useState(false);
  const [s] = useSettings();
  const { data } = useApi<{ alerts: PriceAlert[] }>("/api/watchlist", ["user"]);
  const alerts = data?.alerts ?? [];
  const fired = alerts.filter((a) => a.triggeredAt).length;
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted hover:text-fg" aria-label="Alerts">
        <Bell size={15} />
        {fired > 0 && <span className="num absolute -right-1 -top-1 rounded-full bg-down px-1 text-[9px] font-bold text-white">{fired}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-line bg-panel p-3 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-semibold">Price alerts</span>
              {alerts.length > 0 && (
                <button className="text-[11px] text-muted hover:text-down" onClick={async () => { if (confirm("Remove all alerts?")) await post("/api/alerts", { clearAll: true }); }}>Remove all</button>
              )}
            </div>
            {alerts.length === 0 && <div className="py-4 text-center text-[12px] text-muted">No alerts yet. Open any ticker and use "Alert me at".</div>}
            {alerts.map((a) => (
              <div key={a.id} className="flex items-center justify-between border-t border-line py-2 text-[12px]">
                <div>
                  <span className="num font-semibold">{a.symbol}</span> <span className="text-muted">{a.direction}</span> <span className="num">${a.price}</span>
                  <div className={clsx("text-[10px]", a.triggeredAt ? "text-up" : "text-faint")}>{a.triggeredAt ? `Triggered ${ago(a.triggeredAt)}` : "Waiting"}</div>
                </div>
                <button aria-label="Remove alert" className="text-faint hover:text-down" onClick={async () => {
                  if (s.askBeforeRemoving && !confirm(`Remove the ${a.symbol} alert?`)) return;
                  await post("/api/alerts", { delete: a.id });
                }}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
