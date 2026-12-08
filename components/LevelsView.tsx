"use client";
// The scanner's second view: each stock's price against its pre-market range and yesterday's range,
// with the combined trend. Rows are tinted green (bullish) or red (bearish).
import clsx from "clsx";
import type { Row } from "@/lib/types";
import { price as fPrice, DASH } from "@/lib/format";
import { Pct, Sparkline, TickerLink, WatchStar, Empty } from "./ui";

type Side = "up" | "down" | "in" | null;
const sideOf = (p: number | null, lo: number | null, hi: number | null): Side =>
  p == null || lo == null || hi == null ? null : p > hi ? "up" : p < lo ? "down" : "in";

function Slider({ price, low, high }: { price: number | null; low: number | null; high: number | null }) {
  const side = sideOf(price, low, high);
  if (side == null) return <span className="text-faint">{DASH}</span>;
  const pos = Math.max(0, Math.min(1, (price! - low!) / (high! - low! || 1)));
  const color = side === "up" ? "text-up" : side === "down" ? "text-down" : "text-fg";
  const bg = side === "up" ? "bg-up" : side === "down" ? "bg-down" : "bg-muted";
  return (
    <div className="w-full max-w-[200px]">
      <div className={clsx("num flex justify-between text-[11px] font-semibold", color)}><span>{fPrice(low)}</span><span>{fPrice(high)}</span></div>
      <div className="relative my-1 h-[3px] rounded-full bg-line">
        <div className={clsx("absolute inset-y-0 left-0 rounded-full", bg)} style={{ width: `${pos * 100}%` }} />
        <div className={clsx("absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg", bg)} style={{ left: `${pos * 100}%` }} />
      </div>
      <div className={clsx("num text-[10px] font-semibold", color)}>
        {side === "up" ? "BULLISH ↑" : side === "down" ? "BEARISH ↓" : "INSIDE"} {fPrice(price)}
      </div>
    </div>
  );
}

export function LevelsView({ rows, watch }: { rows: Row[]; watch: string[] }) {
  if (!rows.length) return <Empty>No stocks match these filters yet.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-[12px]">
        <thead>
          <tr className="border-b border-line text-left text-[10px] uppercase tracking-wide text-muted">
            <th className="px-3 py-2 font-semibold">Ticker<div className="font-normal normal-case text-faint">symbol · price</div></th>
            <th className="px-3 py-2 font-semibold">Chg%<div className="font-normal normal-case text-faint">vs prev close</div></th>
            <th className="px-3 py-2 font-semibold">PM Range<div className="font-normal normal-case text-faint">PML → PMH</div></th>
            <th className="px-3 py-2 font-semibold">PD Range<div className="font-normal normal-case text-faint">PDL → PDH</div></th>
            <th className="px-3 py-2 font-semibold">Trend<div className="font-normal normal-case text-faint">PM + PD</div></th>
            <th className="px-3 py-2 font-semibold">Spark<div className="font-normal normal-case text-faint">1D intraday</div></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pm = sideOf(r.price, r.pml, r.pmh), pd = sideOf(r.price, r.pdl, r.pdh);
            // bullish/bearish when the breaks agree (or one breaks and the other is inside)
            const ups = [pm, pd].filter((x) => x === "up").length, downs = [pm, pd].filter((x) => x === "down").length;
            const trend = ups && !downs ? "up" : downs && !ups ? "down" : null;
            return (
              <tr key={r.s} className={clsx("border-b border-line/60", trend === "up" ? "bg-up/10" : trend === "down" ? "bg-down/10" : "")}>
                <td className={clsx("border-l-2 px-3 py-3", trend === "up" ? "border-l-up" : trend === "down" ? "border-l-down" : "border-l-transparent")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <TickerLink s={r.s} className={trend === "up" ? "text-up" : trend === "down" ? "text-down" : ""} />
                      <span className="num text-muted">{fPrice(r.price)}</span>
                    </span>
                    <WatchStar symbol={r.s} on={watch.includes(r.s)} />
                  </div>
                </td>
                <td className="px-3 py-3"><Pct v={r.chg} className="font-semibold" /></td>
                <td className="px-3 py-3"><Slider price={r.price} low={r.pml} high={r.pmh} /></td>
                <td className="px-3 py-3"><Slider price={r.price} low={r.pdl} high={r.pdh} /></td>
                <td className="px-3 py-3">
                  {trend ? (
                    <span className={clsx("rounded border px-2 py-0.5 text-[10px] font-bold", trend === "up" ? "border-up/50 text-up" : "border-down/50 text-down")}>
                      {trend === "up" ? "▲ BULLISH" : "▼ BEARISH"}
                    </span>
                  ) : <span className="rounded border border-line px-2 py-0.5 text-[10px] font-bold text-muted">↔ MIXED</span>}
                </td>
                <td className="px-3 py-3">{r.spark.length > 1 ? <Sparkline data={r.spark} /> : <span className="text-faint">{DASH}</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
