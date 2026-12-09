"use client";
import { useState } from "react";
import clsx from "clsx";
import { ExternalLink } from "lucide-react";
import { useApi } from "@/lib/api";
import { useLive } from "@/lib/live";
import type { NewsItem } from "@/lib/types";
import { ago, etTime, price, DASH } from "@/lib/format";
import { Panel, Tabs, Pct, CategoryPill, Sparkline, Empty, TickerLink, DataNotice } from "@/components/ui";

type Item = NewsItem & {
  session: string; price: number | null; chg: number | null; onWatch: boolean;
  reaction: { move: number | null; label: string | null; spark: number[] };
};
type Resp = {
  items: Item[]; showing: number; total: number; sessionCounts: Record<string, number>; catCounts: Record<string, number>;
  summary: {
    biggest?: { s: string; move: number; category: string }; drop: { s: string; move: number; category: string } | null;
    high: number; onWatch: number; legal: number; legalNoMove: number; developing: { s: string; n: number } | null;
  };
  tickers: { s: string; n: number; chg: number | null }[]; digest: string; sources: { name: string; n: number }[];
};

const SESSIONS = [
  { id: "all", label: "All" }, { id: "pre", label: "Pre-Market" }, { id: "regular", label: "Regular" },
  { id: "after", label: "After-Hours" }, { id: "overnight", label: "Overnight" },
];
const SESSION_TITLE: Record<string, string> = { pre: "PRE-MARKET", regular: "REGULAR SESSION", after: "AFTER-HOURS", overnight: "OVERNIGHT" };
const REACTION_COLOR: Record<string, string> = {
  HIGH: "bg-accent/25 text-accent", MOVED: "bg-up/15 text-up", "NO MOVE YET": "bg-raised text-muted", LOW: "bg-raised text-muted",
};

export default function News() {
  const { openTicker } = useLive();
  const [session, setSession] = useState("all");
  const [cat, setCat] = useState("All");
  const [moved, setMoved] = useState(false);
  const [high, setHigh] = useState(false);
  const [onWatch, setOnWatch] = useState(false);
  const [sort, setSort] = useState("newest");
  const qs = new URLSearchParams({ session, cat, sort, moved: moved ? "1" : "", high: high ? "1" : "", watch: onWatch ? "1" : "" });
  const { data } = useApi<Resp>(`/api/news?${qs}`, ["news", "market", "user"]);
  const s = data?.summary;

  const groups: { key: string; items: Item[] }[] = [];
  for (const it of data?.items ?? []) {
    const last = groups[groups.length - 1];
    if (last && last.key === it.session) last.items.push(it); else groups.push({ key: it.session, items: [it] });
  }
  const chip = (on: boolean, set: (v: boolean) => void, label: string) => (
    <button onClick={() => set(!on)} className={clsx("rounded-lg border px-2 py-1 text-[11px]", on ? "border-accent/60 bg-accent/20 font-semibold" : "border-line text-muted hover:text-fg")}>{label}</button>
  );

  return (
    <div className="flex flex-col gap-3">
      <DataNotice delay={false} />
      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs tabs={SESSIONS} value={session} onChange={setSession} counts={data?.sessionCounts} />
          <div className="ml-auto text-[11px] text-muted"><span className="num text-fg">{data?.total ?? 0}</span> stories today</div>
        </div>
        <div className="grid grid-cols-2 divide-x divide-line text-[11px] sm:grid-cols-3 lg:grid-cols-5">
          <div className="px-4 py-2.5"><div className="text-faint">BIGGEST MOVER</div>{s?.biggest ? <div><TickerLink s={s.biggest.s} /> <Pct v={s.biggest.move} /> <span className="text-faint">{s.biggest.category}</span></div> : DASH}</div>
          <div className="px-4 py-2.5"><div className="text-faint">BIGGEST DROP</div>{s?.drop ? <div><TickerLink s={s.drop.s} /> <Pct v={s.drop.move} /> <span className="text-faint">{s.drop.category}</span></div> : DASH}</div>
          <div className="px-4 py-2.5"><div className="text-faint">HIGH IMPACT</div><span className="num text-[15px] text-accent">{s?.high ?? DASH}</span> <span className="text-faint">moved 4%+</span></div>
          <div className="px-4 py-2.5"><div className="text-faint">ON YOUR WATCHLIST</div><span className="num text-[15px]">{s?.onWatch ?? DASH}</span></div>
          <div className="px-4 py-2.5"><div className="text-faint">DEVELOPING</div>{s?.developing ? <div><TickerLink s={s.developing.s} /> <span className="text-faint">{s.developing.n} stories</span></div> : DASH}</div>
        </div>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-[1fr_300px]">
        <Panel className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2">
            {["All", ...Object.keys(data?.catCounts ?? {})].map((c) => (
              <button key={c} onClick={() => setCat(c)} className={clsx("rounded-lg px-2 py-1 text-[11px]", cat === c ? "bg-accent/20 font-semibold" : "text-muted hover:text-fg")}>
                {c}{c !== "All" && <span className="ml-1 text-faint">{data?.catCounts[c]}</span>}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            {chip(moved, setMoved, "Moved over 2%")}
            {chip(high, setHigh, "High impact")}
            {chip(onWatch, setOnWatch, "On my watchlist")}
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="ml-auto rounded-lg border border-line bg-card px-2 py-1 text-[11px]">
              <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="reaction">Biggest reaction</option>
            </select>
            <span className="text-[11px] text-faint">{data?.showing ?? 0} showing</span>
          </div>
          {!data ? <Empty>Loading news…</Empty> : groups.length === 0 ? <Empty>No stories match.</Empty> : groups.map((g, gi) => (
            <div key={gi}>
              <div className="bg-raised/40 px-4 py-1.5 text-[10px] font-bold tracking-wide text-muted">{SESSION_TITLE[g.key] ?? g.key} · {g.items.length}</div>
              {g.items.map((n) => (
                <div key={n.id} className="flex gap-3 border-b border-line/60 px-4 py-3 hover:bg-raised/30">
                  <div className="w-[70px] shrink-0 text-[11px] leading-tight">
                    <div className="num">{etTime(n.ts, false)}</div>
                    <div className="text-faint">{ago(n.ts)}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      {n.symbols.slice(0, 4).map((sym) => (
                        <button key={sym} onClick={() => openTicker(sym)} className="num rounded bg-raised px-1.5 text-[11px] font-semibold hover:text-accent">{sym}</button>
                      ))}
                      <CategoryPill c={n.category} />
                      {n.wiim && <span className="rounded bg-warn/20 px-1 text-[9px] font-bold text-warn">WHY IT&apos;S MOVING</span>}
                      {n.onWatch && <span className="rounded bg-accent/20 px-1 text-[9px] font-bold text-accent">WATCHING</span>}
                    </div>
                    <a href={n.url} target="_blank" rel="noreferrer" className="text-[13px] font-medium hover:underline">{n.headline} <ExternalLink size={10} className="inline text-faint" /></a>
                    {n.summary && <p className="mt-0.5 line-clamp-2 text-[11px] text-muted">{n.summary}</p>}
                    <div className="mt-1 text-[10px] text-faint">{n.source}</div>
                  </div>
                  <div className="flex w-[110px] shrink-0 flex-col items-end gap-1 text-[11px]">
                    {n.reaction.label && <span className={clsx("rounded px-1.5 py-0.5 text-[9px] font-bold", REACTION_COLOR[n.reaction.label] ?? "bg-raised text-muted")}>{n.reaction.label}</span>}
                    <span className="text-faint">since publish <Pct v={n.reaction.move} /></span>
                    {n.reaction.spark.length > 1 && <Sparkline data={n.reaction.spark} w={60} h={16} />}
                    <span className="num text-muted">{price(n.price)} <Pct v={n.chg} className="text-[10px]" /></span>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel className="p-3">
            <div className="mb-2 text-[10px] font-bold tracking-wide text-muted">TICKERS IN THE NEWS</div>
            {(data?.tickers ?? []).length === 0 ? <div className="text-[11px] text-faint">{DASH}</div> : data!.tickers.map((t) => (
              <button key={t.s} onClick={() => openTicker(t.s)} className="flex w-full items-center justify-between py-1 text-[12px] hover:text-accent">
                <span className="num font-semibold">{t.s}</span><span className="text-faint">{t.n} {t.n === 1 ? "story" : "stories"}</span><Pct v={t.chg} />
              </button>
            ))}
          </Panel>
          <Panel className="p-3">
            <div className="mb-2 text-[10px] font-bold tracking-wide text-muted">DIGEST</div>
            <p className="text-[12px] text-muted">{data?.digest ?? DASH}</p>
            {!!s?.legal && <p className="mt-2 text-[11px] text-faint">{s.legal} legal stories today ({s.legalNoMove} with no move yet) — usually law-firm ads.</p>}
          </Panel>
          <Panel className="p-3">
            <div className="mb-2 text-[10px] font-bold tracking-wide text-muted">SOURCES TODAY</div>
            {(data?.sources ?? []).map((x) => (
              <div key={x.name} className="flex justify-between py-0.5 text-[12px]"><span>{x.name}</span><span className="num text-faint">{x.n}</span></div>
            ))}
          </Panel>
        </div>
      </div>
    </div>
  );
}
