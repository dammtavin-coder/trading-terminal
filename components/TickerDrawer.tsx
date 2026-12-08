"use client";
// Opens from any ticker: full chart (1m / 5m / 15m / 1D) with PDH, PDL, PMH, PML and the 8 EMA,
// plus that stock's news and insider filings.
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { X, ExternalLink, Bell } from "lucide-react";
import { createChart, CandlestickSeries, HistogramSeries, LineSeries, LineStyle, type IChartApi, type UTCTimestamp } from "lightweight-charts";
import { useLive } from "@/lib/live";
import { useSettings } from "@/lib/settings";
import { post } from "@/lib/api";
import type { Bar, Filing, NewsItem, Row } from "@/lib/types";
import { price, pct, big, ago, etTime, money, DASH } from "@/lib/format";
import { CategoryPill, Pct, Tags, WatchStar } from "./ui";

const TFS = ["1m", "5m", "15m", "1D"] as const;

function emaSeries(bars: Bar[], n = 8) {
  const k = 2 / (n + 1);
  const out: { time: UTCTimestamp; value: number }[] = [];
  let e: number | null = null;
  bars.forEach((b, i) => {
    if (i < n - 1) return;
    e = e == null ? bars.slice(0, n).reduce((a, x) => a + x.c, 0) / n : b.c * k + e * (1 - k);
    out.push({ time: (b.t / 1000) as UTCTimestamp, value: e });
  });
  return out;
}

export function TickerDrawer() {
  const { ticker, openTicker } = useLive();
  const [s] = useSettings();
  const [tf, setTf] = useState<(typeof TFS)[number]>("5m");
  const [info, setInfo] = useState<{ row: Row | null; name: string; news: NewsItem[]; filings: Filing[]; onWatch: boolean } | null>(null);
  const [status, setStatus] = useState("");
  const [alertPrice, setAlertPrice] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);

  useEffect(() => {
    if (!ticker) return;
    setInfo(null);
    fetch(`/api/ticker?symbol=${ticker}`).then((r) => r.json()).then(setInfo).catch(() => {});
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && openTicker(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ticker, openTicker]);

  useEffect(() => {
    if (!ticker || !box.current) return;
    const css = (v: string) => `rgb(${getComputedStyle(document.documentElement).getPropertyValue(v).trim().replace(/ /g, ",")})`;
    const c = createChart(box.current, {
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: css("--muted"), fontFamily: "var(--font-mono)" },
      grid: { vertLines: { color: css("--line") }, horzLines: { color: css("--line") } },
      rightPriceScale: { borderColor: css("--line") },
      timeScale: { borderColor: css("--line"), timeVisible: tf !== "1D", secondsVisible: false },
      localization: { timeFormatter: (t: number) => (tf === "1D" ? new Date(t * 1000).toLocaleDateString("en-US", { timeZone: "America/New_York" }) : etTime(t * 1000, false)) },
    });
    chart.current = c;
    const up = s.candleStyle === "alt" ? "#3b9be8" : "#22c55e";
    const down = s.candleStyle === "alt" ? "#efe6c4" : "#f05252";
    const candles = c.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false });
    const vol = c.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" } });
    c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    const ema = c.addSeries(LineSeries, { color: "#8b5cf6", lineWidth: 2, priceLineVisible: false, lastValueVisible: false, title: "8 EMA" });

    setStatus("Loading chart…");
    let alive = true;
    fetch(`/api/bars?symbol=${ticker}&tf=${tf}`).then((r) => r.json()).then((j) => {
      if (!alive) return;
      const bars: Bar[] = j.bars || [];
      if (!bars.length) { setStatus("No chart data (market data not connected yet)."); return; }
      setStatus("");
      candles.setData(bars.map((b) => ({ time: (b.t / 1000) as UTCTimestamp, open: b.o, high: b.h, low: b.l, close: b.c })));
      vol.setData(bars.map((b) => ({ time: (b.t / 1000) as UTCTimestamp, value: b.v, color: b.c >= b.o ? up + "66" : down + "66" })));
      ema.setData(emaSeries(bars));
      const L = j.levels || {};
      const line = (p: number | null, title: string, color: string) =>
        p != null && candles.createPriceLine({ price: p, color, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title });
      line(L.pdh, "PDH", "#22c55e");
      line(L.pdl, "PDL", "#f05252");
      if (tf !== "1D") { line(L.pmh, "PMH", "#f59e0b"); line(L.pml, "PML", "#f59e0b"); }
      c.timeScale().fitContent();
    }).catch(() => setStatus("Couldn't load the chart."));
    return () => { alive = false; c.remove(); chart.current = null; };
  }, [ticker, tf, s.candleStyle]);

  if (!ticker) return null;
  const r = info?.row;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={() => openTicker(null)} />
      <aside className="relative flex h-full w-full max-w-[920px] flex-col overflow-y-auto border-l border-line bg-panel">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-panel p-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="num text-[20px] font-semibold">{ticker}</span>
              <span className="num text-[18px]">{price(r?.price)}</span>
              <Pct v={r?.chg} className="text-[14px]" />
              {r?.priceSrc === "delayed" && <span className="text-[10px] text-faint">15 min behind</span>}
              <WatchStar symbol={ticker} on={!!info?.onWatch} />
            </div>
            <div className="truncate text-[12px] text-muted">{info?.name}</div>
            {r && <div className="mt-1.5"><Tags tags={r.tags} max={6} /></div>}
          </div>
          <button onClick={() => openTicker(null)} className="text-muted hover:text-fg" aria-label="Close"><X size={20} /></button>
        </div>

        <div className="p-4">
          <div className="mb-2 flex items-center gap-1">
            {TFS.map((t) => (
              <button key={t} onClick={() => setTf(t)} className={clsx("rounded-md px-2.5 py-1 text-[12px]", tf === t ? "bg-accent/20 font-semibold" : "text-muted hover:text-fg")}>{t}</button>
            ))}
            <span className="ml-auto text-[10px] text-faint">dashed: PDH · PDL · PMH · PML — purple: 8 EMA</span>
          </div>
          <div className="relative h-[380px] rounded-xl border border-line">
            <div ref={box} className="absolute inset-0" />
            {status && <div className="absolute inset-0 flex items-center justify-center text-[12px] text-muted">{status}</div>}
          </div>

          {r && (
            <div className="mt-3 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
              {[
                ["PDH", price(r.pdh)], ["PDL", price(r.pdl)], ["PMH", price(r.pmh)], ["PML", price(r.pml)],
                ["8 EMA", r.ema8?.toFixed(2) ?? DASH], ["RVOL", r.rvol ? `${r.rvol.toFixed(1)}×` : DASH], ["Volume", big(r.vol)], ["% ADV", r.pctAdv ? `${Math.round(r.pctAdv)}%` : DASH],
                ["Gap", pct(r.gap)], ["5D", pct(r.chg5d)], ["OR high", price(r.orHigh)], ["Mkt cap", r.mcap ? `$${big(r.mcap)}` : DASH],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg border border-line bg-bg/40 px-3 py-2">
                  <div className="text-[10px] uppercase text-faint">{k}</div>
                  <div className="num">{v}</div>
                </div>
              ))}
            </div>
          )}

          <form className="mt-3 flex flex-wrap items-center gap-2 text-[12px]" onSubmit={async (e) => {
            e.preventDefault();
            const p = Number(alertPrice);
            if (!(p > 0)) return;
            await post("/api/alerts", { symbol: ticker, price: p, direction: r?.price != null && p < r.price ? "below" : "above" });
            setAlertPrice("");
            alert(`Alert set: ${ticker} ${r?.price != null && p < r.price ? "below" : "above"} $${p}`);
          }}>
            <Bell size={14} className="text-muted" />
            <span className="text-muted">Alert me at</span>
            <input value={alertPrice} onChange={(e) => setAlertPrice(e.target.value)} placeholder="$ price" inputMode="decimal"
              className="num w-24 rounded-md border border-line bg-bg/60 px-2 py-1 outline-none focus:border-accent" />
            <button className="rounded-md bg-accent px-3 py-1 font-semibold text-white">Set alert</button>
          </form>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">News</h3>
              {info?.news.length ? info.news.map((n) => (
                <a key={n.id} href={n.url} target="_blank" rel="noreferrer" className="mb-2 block rounded-lg border border-line p-2.5 hover:bg-raised/40">
                  <div className="mb-1 flex items-center gap-2 text-[10px] text-muted"><CategoryPill c={n.category} /> {n.source} · {ago(n.ts)}</div>
                  <div className="text-[12px] leading-snug">{n.headline}</div>
                </a>
              )) : <div className="text-[12px] text-faint">No stories in the last few days.</div>}
            </div>
            <div>
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">Insider filings (Form 4)</h3>
              {info?.filings.length ? info.filings.map((f) => (
                <a key={f.acc} href={f.url} target="_blank" rel="noreferrer" className="mb-2 block rounded-lg border border-line p-2.5 text-[12px] hover:bg-raised/40">
                  <div className="flex items-center justify-between">
                    <span className={clsx("font-semibold", f.type === "BUY" ? "text-up" : f.type === "SELL" ? "text-down" : "text-warn")}>{f.type}</span>
                    <span className="text-[10px] text-muted">{ago(f.filedAt)} <ExternalLink size={10} className="inline" /></span>
                  </div>
                  <div className="text-muted">{f.insider} · {f.role}</div>
                  <div className="num">{f.shares > 0 ? "+" : ""}{big(f.shares)} sh {f.avgPrice ? `@ ~$${f.avgPrice.toFixed(2)}` : ""} {f.value ? money(f.value) : ""}</div>
                </a>
              )) : <div className="text-[12px] text-faint">No Form 4 filings in the last week.</div>}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
