"use client";
// Column definitions shared by the scanner-style tables.
import clsx from "clsx";
import type { Row } from "@/lib/types";
import { price, big, mult, pct as fPct, DASH, ago } from "@/lib/format";
import { Bar, Col, LevelCell, Pct, RangeBar, Sparkline, Tag, Tags, TickerLink, WatchStar } from "./ui";

export function tickerCol<R extends Row>(watch: string[], opts: { badge?: string; showChg?: boolean } = {}): Col<R> {
  return {
    id: "ticker", group: "TICKER", label: "Ticker", sub: opts.showChg ? "symbol · price · change" : "symbol · price", sort: "ticker", width: "190px", mobile: true,
    render: (r) => (
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <TickerLink s={r.s} className={clsx(r.chg != null && (r.chg > 0 ? "text-up" : r.chg < 0 ? "text-down" : ""))} />
            {opts.badge && <Tag t={opts.badge} />}
            <span className="num text-muted">{price(r.price)}</span>
            {r.priceSrc === "delayed" && <span title="15 minutes behind" className="text-[9px] text-faint">15m</span>}
            {opts.showChg && <Pct v={r.chg} className="text-[11px]" />}
          </div>
          <div className="mt-1"><Tags tags={r.tags} /></div>
        </div>
        <WatchStar symbol={r.s} on={watch.includes(r.s)} />
      </div>
    ),
  };
}

const NEWS_CHIP: Record<string, string> = { Earnings: "EARN", FDA: "FDA", "M&A": "DEAL", Deal: "DEAL", Legal: "LEGAL" };

export const newsCol = <R extends Row>(): Col<R> => ({
  id: "news", group: "NEWS", label: "News", sub: "WIIM first, else latest wire", width: "280px", mobile: true,
  render: (r) =>
    r.news ? (
      <div className="line-clamp-4 text-[11px] leading-snug text-fg/90">
        {r.news.wiim && <Tag t="WIIM" className="mr-1" />}
        <Tag t={NEWS_CHIP[r.news.category] ?? "NEWS"} className="mr-1" />
        {r.news.wiim && r.news.summary ? r.news.summary : r.news.headline}
        <span className="ml-1 text-faint">· {ago(r.news.ts)}</span>
      </div>
    ) : <span className="text-faint">{DASH}</span>,
});

export const rvolCol = <R extends Row>(): Col<R> => ({
  id: "rvol", group: "VOLUME", label: "RVOL", sub: "vs 30-day avg, same time", sort: "rvol", width: "120px", mobile: true,
  render: (r) => (
    <div>
      <div className={clsx("num font-semibold", (r.rvol ?? 0) >= 2 ? "text-warn" : "text-fg")}>{mult(r.rvol)}</div>
      <Bar value={r.rvol} max={5} color={(r.rvol ?? 0) >= 2 ? "bg-warn" : "bg-muted"} className="mt-1 max-w-[110px]" />
    </div>
  ),
});

export const chgCol = <R extends Row>(group = "MOMENTUM"): Col<R> => ({
  id: "chg", group, label: "CHG%", sub: "vs prev close", sort: "chg", mobile: true,
  render: (r) => <Pct v={r.chg} className="font-semibold" />,
});

export const gapCol = <R extends Row>(group = "MOMENTUM"): Col<R> => ({
  id: "gap", group, label: "GAP%", sub: "open vs prev close", sort: "gap",
  render: (r) => <Pct v={r.gap} />,
});

export const pmRangeCol = <R extends Row>(): Col<R> => ({
  id: "pm", group: "LEVELS", label: "PM Range", sub: "vs pre-mkt high / low", mobile: true,
  render: (r) => <LevelCell price={r.price} high={r.pmh} low={r.pml} hiLabel="PMH" loLabel="PML" />,
});

export const pdLevelCol = <R extends Row>(): Col<R> => ({
  id: "pd", group: "LEVELS", label: "PD Range", sub: "vs PDH / PDL", sort: "pdPos", mobile: true,
  render: (r) => <LevelCell price={r.price} high={r.pdh} low={r.pdl} hiLabel="PDH" loLabel="PDL" />,
});

export const pdBarCol = <R extends Row>(): Col<R> => ({
  id: "pdbar", group: "LEVELS", label: "PD Range", sub: "Previous Day Low → Current → Previous Day High", sort: "pdPos", width: "200px", mobile: true,
  render: (r) => <RangeBar price={r.price} low={r.pdl} high={r.pdh} />,
});

export const sparkCol = <R extends Row>(sub = "1D intraday"): Col<R> => ({
  id: "spark", group: "CHART", label: "Spark", sub,
  render: (r) => <Sparkline data={r.spark} />,
});

export const volumeCol = <R extends Row>(): Col<R> => ({
  id: "vol", group: "VOLUME", label: "Volume", sub: "vs ADV", sort: "vol", mobile: true,
  render: (r) => (
    <div className="num whitespace-nowrap">
      {big(r.vol)} <span className="text-faint">·</span>{" "}
      <span className={clsx((r.pctAdv ?? 0) >= 100 ? "text-warn" : "text-muted")}>{r.pctAdv == null ? DASH : `${Math.round(r.pctAdv)}%`}</span>
    </div>
  ),
});

export const emaCol = <R extends Row>(): Col<R> => ({
  id: "ema", group: "LEVELS", label: "8 EMA",
  render: (r) => (
    <div className="leading-tight">
      <div className={clsx("text-[10px] font-semibold", r.ema?.label === "Above" ? "text-up" : r.ema?.label === "Below" ? "text-down" : "text-warn")}>
        {r.ema ? (r.ema.label === "Testing" ? "Testing" : `${r.ema.label} ${fPct(r.ema.pct, 1)}`) : DASH}
      </div>
      <div className="num text-[11px] text-muted">8 EMA {r.ema8 == null ? DASH : r.ema8.toFixed(2)}</div>
    </div>
  ),
});
