"use client";
import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Check, Clock, TrendingDown, TrendingUp, Minus, Plus, Trash2 } from "lucide-react";
import { useApi, post } from "@/lib/api";
import { useLive } from "@/lib/live";
import { useSettings } from "@/lib/settings";
import type { NewsItem, Pick, PriceAlert, Row } from "@/lib/types";
import { ago, pct as fPct, price, DASH } from "@/lib/format";
import { Dot, Panel, Pct, Sparkline, TickerLink, Empty, DataNotice } from "@/components/ui";

type Dash = {
  name: string; summary: string; activeSetups: number; movers: number; bias: string | null; focus: string[];
  breadth: { counts: number[]; advancers: number; decliners: number; total: number; buckets: string[] };
  best: { breakdowns: number; coils: number; breakouts: number };
  sectors: { symbol: string; name: string; chg: number | null; status: string | null; leaders: string[]; laggards: string[] }[];
  news: (NewsItem & { sentiment: string })[];
};

function greeting() {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false }));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const levelDot = (r: Row | null, hi: "pdh" | "pmh", lo: "pdl" | "pml") =>
  !r || r.price == null || r[hi] == null || r[lo] == null ? null : r.price > (r[hi] as number) ? "up" : r.price < (r[lo] as number) ? "down" : "flat";

export default function Dashboard() {
  const { data: d } = useApi<Dash>("/api/dashboard", ["market", "news", "user"]);
  const [s] = useSettings();
  const name = d?.name || s.displayName || "Trader";
  const max = Math.max(1, ...(d?.breadth.counts ?? [1]));
  const bearish = d?.bias?.includes("Bear");

  return (
    <div className="flex flex-col gap-3">
      <DataNotice />
      <div className="grid gap-3 xl:grid-cols-[1fr_1.7fr]">
        <Panel className="p-4">
          <div className="flex gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-[11px] font-bold text-white">{name.slice(0, 2).toUpperCase()}</div>
            <div>
              <div className="text-[14px] font-semibold">{greeting()}, {name}</div>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">{d?.summary ?? "Loading…"}</p>
              <div className="mt-2 flex items-center gap-1 text-[11px] text-faint"><Clock size={11} /> {d?.activeSetups ?? DASH} active setups · {d?.movers ?? DASH} stocks moving 4%+</div>
            </div>
          </div>
        </Panel>

        <Panel className="p-4">
          <div className="flex flex-wrap justify-between gap-4">
            <div className="min-w-[220px]">
              <div className="text-[14px] font-semibold">Today&apos;s Game Plan</div>
              <div className="text-[11px] text-muted">Playbook for the session</div>
              <div className="mt-3 text-[10px] font-bold uppercase tracking-wide text-muted">Market bias</div>
              <div className={clsx("mt-1 flex items-center gap-2 text-[16px] font-semibold", bearish ? "text-down" : d?.bias?.includes("Bull") ? "text-up" : "text-fg")}>
                {bearish ? <TrendingDown size={16} /> : d?.bias?.includes("Bull") ? <TrendingUp size={16} /> : <Minus size={16} />} {d?.bias ?? DASH}
              </div>
              <div className="mt-3 text-[10px] font-bold uppercase tracking-wide text-muted">Focus sectors</div>
              <div className="mt-1 flex gap-1.5">{(d?.focus ?? []).map((f) => <span key={f} className="rounded-md bg-accent/20 px-2 py-0.5 text-[11px] font-semibold text-accent">{f}</span>)}</div>
              <div className="mt-3 text-[10px] font-bold uppercase tracking-wide text-muted">Best setups today</div>
              <ul className="mt-1 space-y-1 text-[12px]">
                {[["Breakdowns under prior-day low", d?.best.breakdowns], ["Inside-day coils", d?.best.coils], ["Breakouts over prior-day high", d?.best.breakouts]].map(([l, n]) => (
                  <li key={l as string} className="flex items-center gap-2"><Check size={12} className="text-up" /> {l} <span className="num text-faint">· {n ?? DASH}</span></li>
                ))}
              </ul>
            </div>
            <div className="min-w-[280px] flex-1">
              <div className="flex justify-between text-[12px]"><span className="font-semibold">Breadth · Advancers vs Decliners</span><Link href="/news" className="text-accent">Open market news</Link></div>
              <div className="num text-right text-[10px] text-muted">Total {d?.breadth.total.toLocaleString() ?? DASH}</div>
              <div className="mt-2 flex h-[110px] items-end gap-2">
                {(d?.breadth.counts ?? []).map((n, i) => (
                  <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
                    <span className={clsx("num text-[9px]", i < 4 ? "text-down" : i > 4 ? "text-up" : "text-muted")}>{n.toLocaleString()}</span>
                    <div className={clsx("w-full max-w-[26px] rounded-t", i < 4 ? "bg-down" : i > 4 ? "bg-up" : "bg-muted")} style={{ height: `${Math.max(3, (n / max) * 80)}px` }} />
                    <span className="num whitespace-nowrap text-[8px] text-faint">{d?.breadth.buckets[i]}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[12px] font-semibold">
                <span className="text-down">Decliners {d?.breadth.decliners.toLocaleString() ?? DASH}</span>
                <span className="text-up">Advancers {d?.breadth.advancers.toLocaleString() ?? DASH}</span>
              </div>
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <MyPicks />
        <MyWatchlist />
        <NewsFeed items={d?.news ?? []} />
      </div>

      <Panel className="p-4">
        <div className="flex items-start justify-between">
          <div><div className="text-[14px] font-semibold">Sector Rotation</div><div className="text-[11px] text-muted">Where money is moving — and the stocks pushing each sector</div></div>
          <Link href="/sector-heat-map" className="text-[12px] text-accent">View heatmap →</Link>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {(d?.sectors ?? []).map((c) => {
            const up = (c.chg ?? 0) >= 0;
            const names = up ? c.leaders : c.laggards;
            return (
              <div key={c.symbol} className="min-w-[150px] flex-1 rounded-xl border border-line bg-bg/40 p-2.5">
                <div className="flex justify-between gap-2 text-[11px]"><span className="truncate font-semibold">{c.name}</span><Pct v={c.chg} /></div>
                <div className="text-[10px] text-faint">{c.symbol}</div>
                <div className={clsx("mt-1.5 text-[10px] font-semibold", c.status === "Strong bullish" ? "text-up" : c.status === "Bearish" || c.status === "Weak" ? "text-down" : "text-muted")}>{c.status ?? DASH}</div>
                <div className="mt-1 text-[9px] font-bold uppercase text-faint">{up ? "Leaders" : "Laggards"}</div>
                <div className="num text-[10px]">{names.length ? names.join(" · ") : DASH}</div>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex items-center justify-center gap-1 text-[10px] text-faint"><Clock size={10} /> Sector data from live snapshots</div>
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------ My Picks
function MyPicks() {
  const { data } = useApi<{ picks: (Pick & { row: Row | null })[] }>("/api/picks", ["user", "market"]);
  const [filter, setFilter] = useState("All");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ symbol: "", trend: "Bullish", setup: "", notes: "", confidence: "normal" });
  const [s] = useSettings();
  const picks = (data?.picks ?? []).filter((p) =>
    filter === "All" ? true : filter === "Bullish" || filter === "Bearish" ? p.trend === filter : filter === "New" ? Date.now() - p.createdAt < 86400_000 : p.confidence === "high");
  return (
    <Panel className="flex min-h-[360px] flex-col p-4">
      <div className="flex items-start justify-between">
        <div><div className="text-[14px] font-semibold">My Picks</div><div className="text-[11px] text-muted">Your hand-picked setups</div></div>
        <button onClick={() => setAdding(!adding)} className="flex items-center gap-1 text-[12px] text-accent"><Plus size={13} /> Add pick</button>
      </div>
      {adding && (
        <form className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-line bg-bg/40 p-3 text-[12px]" onSubmit={async (e) => {
          e.preventDefault();
          await post("/api/picks", form);
          setForm({ symbol: "", trend: "Bullish", setup: "", notes: "", confidence: "normal" });
          setAdding(false);
        }}>
          <input required placeholder="Ticker" value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value.toUpperCase() })} className="num rounded-md border border-line bg-bg/60 px-2 py-1.5 outline-none" />
          <select value={form.trend} onChange={(e) => setForm({ ...form, trend: e.target.value })} className="rounded-md border border-line bg-bg/60 px-2 py-1.5"><option>Bullish</option><option>Bearish</option></select>
          <input placeholder="Setup (e.g. Inside-day coil)" value={form.setup} onChange={(e) => setForm({ ...form, setup: e.target.value })} className="col-span-2 rounded-md border border-line bg-bg/60 px-2 py-1.5 outline-none" />
          <textarea placeholder="My notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="col-span-2 rounded-md border border-line bg-bg/60 px-2 py-1.5 outline-none" rows={2} />
          <label className="flex items-center gap-2 text-muted"><input type="checkbox" checked={form.confidence === "high"} onChange={(e) => setForm({ ...form, confidence: e.target.checked ? "high" : "normal" })} /> High confidence</label>
          <button className="rounded-md bg-accent py-1.5 font-semibold text-white">Save pick</button>
        </form>
      )}
      <div className="mt-3 flex flex-wrap gap-1">
        {["All", "Bullish", "Bearish", "New", "High confidence"].map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={clsx("rounded-full border px-3 py-1 text-[11px]", filter === f ? "border-accent/50 bg-accent/20" : "border-line text-muted")}>{f}</button>
        ))}
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-[12px]">
          <thead><tr className="text-left text-[10px] text-muted"><th className="py-2">Ticker</th><th>Trend</th><th>PD</th><th>PM</th><th>Setup</th><th>My notes</th><th>Chart</th><th>Updated</th><th /></tr></thead>
          <tbody>
            {picks.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <td className="py-2.5"><TickerLink s={p.symbol} /></td>
                <td><span className={clsx("rounded px-1.5 py-0.5 text-[10px] font-semibold", p.trend === "Bullish" ? "bg-up/15 text-up" : "bg-down/15 text-down")}>{p.trend}</span></td>
                <td><Dot state={levelDot(p.row, "pdh", "pdl")} /></td>
                <td><Dot state={levelDot(p.row, "pmh", "pml")} /></td>
                <td className="max-w-[120px]">{p.setup || DASH}</td>
                <td className="max-w-[160px] text-[11px] text-muted">{p.notes || DASH}</td>
                <td><Sparkline data={p.row?.spark ?? []} w={56} /></td>
                <td className="whitespace-nowrap text-[11px] text-faint">{ago(p.updatedAt)}</td>
                <td><button aria-label="Delete pick" className="text-faint hover:text-down" onClick={async () => { if (!s.askBeforeRemoving || confirm(`Delete the ${p.symbol} pick?`)) await post("/api/picks", { delete: p.id }); }}><Trash2 size={12} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!picks.length && <Empty>No picks yet — click “Add pick”.</Empty>}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------ My Watchlist
function MyWatchlist() {
  const { data } = useApi<{ symbols: string[]; rows: Row[]; alerts: PriceAlert[]; suggested: Pick[] }>("/api/watchlist", ["user", "market"]);
  const [tab, setTab] = useState("Watching");
  const [s] = useSettings();
  return (
    <Panel className="flex min-h-[360px] flex-col p-4">
      <div className="text-[14px] font-semibold">My Watchlist</div>
      <div className="mt-3 flex gap-1">
        {["Watching", "Suggested", "Alerts"].map((t) => (
          <button key={t} onClick={() => setTab(t)} className={clsx("rounded-lg px-3 py-1.5 text-[12px]", tab === t ? "bg-accent/20 text-accent" : "text-muted")}>{t}</button>
        ))}
      </div>
      <div className="mt-2 flex-1">
        {tab === "Watching" && (data?.rows.length ? data.rows.map((r) => (
          <div key={r.s} className="flex items-center justify-between border-b border-line py-2 text-[12px]">
            <TickerLink s={r.s} />
            <span className="num">{price(r.price)}</span>
            <Pct v={r.chg} />
            <Sparkline data={r.spark ?? []} w={56} />
            <button aria-label="Remove" className="text-faint hover:text-down" onClick={async () => { if (!s.askBeforeRemoving || confirm(`Remove ${r.s}?`)) await post("/api/watchlist", { symbol: r.s, remove: true }); }}><Trash2 size={12} /></button>
          </div>
        )) : <Empty>Your watchlist is empty. Click the ☆ next to any ticker to add it.</Empty>)}
        {tab === "Watching" && !!data?.suggested.length && (
          <div className="mt-4">
            <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">Suggested adds</div>
            {data.suggested.map((p) => (
              <div key={p.id} className="flex items-start justify-between gap-2 py-1.5 text-[12px]">
                <div><span className="num font-semibold">{p.symbol}</span> <span className="text-muted">{p.notes || p.setup}</span></div>
                <button className="text-accent" onClick={() => post("/api/watchlist", { symbol: p.symbol })}>Add</button>
              </div>
            ))}
          </div>
        )}
        {tab === "Suggested" && (data?.suggested.length ? data.suggested.map((p) => (
          <div key={p.id} className="flex items-start justify-between gap-2 border-b border-line py-2 text-[12px]">
            <div><span className="num font-semibold">{p.symbol}</span> <span className="text-muted">{p.notes || p.setup}</span></div>
            <button className="text-accent" onClick={() => post("/api/watchlist", { symbol: p.symbol })}>Add</button>
          </div>
        )) : <Empty>Suggestions come from your picks that aren&apos;t on the watchlist yet.</Empty>)}
        {tab === "Alerts" && <AlertForm alerts={data?.alerts ?? []} />}
      </div>
    </Panel>
  );
}

function AlertForm({ alerts }: { alerts: PriceAlert[] }) {
  const [f, setF] = useState({ symbol: "", direction: "above", price: "" });
  return (
    <div>
      <form className="flex flex-wrap gap-2 text-[12px]" onSubmit={async (e) => { e.preventDefault(); await post("/api/alerts", { ...f, price: Number(f.price) }); setF({ symbol: "", direction: "above", price: "" }); }}>
        <input required placeholder="Ticker" value={f.symbol} onChange={(e) => setF({ ...f, symbol: e.target.value.toUpperCase() })} className="num w-20 rounded-md border border-line bg-bg/60 px-2 py-1.5 outline-none" />
        <select value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })} className="rounded-md border border-line bg-bg/60 px-2"><option value="above">above</option><option value="below">below</option></select>
        <input required placeholder="$ price" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} className="num w-20 rounded-md border border-line bg-bg/60 px-2 py-1.5 outline-none" />
        <button className="rounded-md bg-accent px-3 font-semibold text-white">Add alert</button>
      </form>
      <div className="mt-3">
        {alerts.map((a) => (
          <div key={a.id} className="flex justify-between border-b border-line py-2 text-[12px]">
            <span><span className="num font-semibold">{a.symbol}</span> {a.direction} <span className="num">${a.price}</span></span>
            <span className={a.triggeredAt ? "text-up" : "text-faint"}>{a.triggeredAt ? `fired ${ago(a.triggeredAt)}` : "waiting"}</span>
          </div>
        ))}
        {!alerts.length && <div className="py-4 text-center text-[12px] text-muted">Alerts pop up here and as browser notifications (turn them on in Settings).</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ News feed
function NewsFeed({ items }: { items: (NewsItem & { sentiment: string })[] }) {
  const { openTicker } = useLive();
  return (
    <Panel className="flex max-h-[460px] min-h-[360px] flex-col p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[14px] font-semibold">News Feed <span className="flex items-center gap-1 rounded bg-up/15 px-1.5 text-[9px] font-bold text-up"><span className="h-1.5 w-1.5 rounded-full bg-up" />LIVE</span></div>
        <Link href="/news" className="text-[12px] text-accent">View all</Link>
      </div>
      <div className="mt-2 flex-1 overflow-y-auto pr-1">
        {items.map((n) => (
          <button key={n.id} onClick={() => openTicker(n.symbols[0])} className="block w-full border-b border-line py-2.5 text-left">
            <div className={clsx("text-[11px] font-semibold", n.sentiment === "Bullish" ? "text-up" : n.sentiment === "Bearish" ? "text-down" : "text-muted")}>{n.symbols[0]} · {n.sentiment}</div>
            <div className="text-[12px] leading-snug">{n.headline}</div>
            <div className="text-[10px] text-faint">{ago(n.ts)}</div>
          </button>
        ))}
        {!items.length && <Empty>No stories yet today.</Empty>}
      </div>
    </Panel>
  );
}

void fPct;
