"use client";
import { useState } from "react";
import clsx from "clsx";
import { ExternalLink } from "lucide-react";
import { useApi } from "@/lib/api";
import { useLive } from "@/lib/live";
import type { Filing } from "@/lib/types";
import { big, money, price, etTime, DASH } from "@/lib/format";
import { Panel, Tabs, Empty, Tags, Bar } from "@/components/ui";

type F = Filing & { pValue: number; sValue: number; hasP: boolean; hasS: boolean; price: number | null; tags: string[]; pdh: number | null; pdl: number | null; hasNews: boolean };
type Resp = {
  counts: Record<string, number>; showing: number; total: number;
  groups: { date: string; label: string; items: F[] }[];
  summary: {
    bigBuy?: { s: string; value: number; role: string }; bigSale?: { s: string; value: number; role: string };
    buys: number; buyValue: number; sales: number; saleValue: number;
    cluster: { s: string; n: number; names: string[] } | null; clusters: number; onWatch: number;
  };
  mostBought: { s: string; value: number; insiders: number }[];
  clusters: { s: string; n: number; names: string[] }[];
  who: Record<string, number>; whoTotal: number;
};

const TABS = [{ id: "acquired", label: "Acquired" }, { id: "bought", label: "Open-Market Buys" }, { id: "disposed", label: "Disposed" }, { id: "all", label: "All" }];
const TYPE_COLOR: Record<string, string> = {
  BUY: "bg-up/20 text-up", SELL: "bg-down/20 text-down", GRANT: "bg-info/20 text-info", EXERCISE: "bg-accent/20 text-accent",
  TAX: "bg-raised text-muted", GIFT: "bg-raised text-muted", OTHER: "bg-raised text-muted",
};

export default function Form4() {
  const { openTicker } = useLive();
  const [tab, setTab] = useState("acquired");
  const { data } = useApi<Resp>(`/api/form4?tab=${tab}`, ["form4", "market"]);
  const s = data?.summary;

  return (
    <div className="flex flex-col gap-3">
      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs tabs={TABS} value={tab} onChange={setTab} counts={data?.counts} />
          <div className="ml-auto text-[11px] text-muted">From SEC EDGAR · <span className="num text-fg">{data?.total ?? 0}</span> filings</div>
        </div>
        <div className="grid grid-cols-2 divide-x divide-line text-[11px] lg:grid-cols-4">
          <div className="px-4 py-2.5"><div className="text-faint">BIGGEST BUY</div>{s?.bigBuy ? <div><button onClick={() => openTicker(s.bigBuy!.s)} className="num font-semibold hover:text-accent">{s.bigBuy.s}</button> <span className="num text-up">{money(s.bigBuy.value)}</span> <span className="text-faint">{s.bigBuy.role}</span></div> : DASH}</div>
          <div className="px-4 py-2.5"><div className="text-faint">BIGGEST SALE</div>{s?.bigSale ? <div><button onClick={() => openTicker(s.bigSale!.s)} className="num font-semibold hover:text-accent">{s.bigSale.s}</button> <span className="num text-down">{money(s.bigSale.value)}</span> <span className="text-faint">{s.bigSale.role}</span></div> : DASH}</div>
          <div className="px-4 py-2.5"><div className="text-faint">BUYS vs SALES</div><span className="num text-up">{s?.buys ?? DASH} · {money(s?.buyValue)}</span> <span className="text-faint">vs</span> <span className="num text-down">{s?.sales ?? DASH} · {money(s?.saleValue)}</span></div>
          <div className="px-4 py-2.5"><div className="text-faint">CLUSTER BUYING</div>{s?.cluster ? <div><span className="num font-semibold">{s.cluster.s}</span> <span className="text-accent">{s.cluster.n} insiders</span></div> : <span className="text-faint">none this week</span>}</div>
        </div>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-[1fr_300px]">
        <Panel className="overflow-hidden">
          {!data ? <Empty>Loading filings…</Empty> : data.groups.length === 0 ? <Empty>No filings in this tab yet.</Empty> : data.groups.map((g) => (
            <div key={g.date}>
              <div className="bg-raised/40 px-4 py-1.5 text-[10px] font-bold tracking-wide text-muted">{g.label} · {g.items.length}</div>
              {g.items.map((f) => (
                <div key={f.acc} className="flex flex-wrap items-start gap-3 border-b border-line/60 px-4 py-3 hover:bg-raised/30">
                  <div className="w-[64px] shrink-0 text-[11px] text-faint num">{etTime(f.filedAt, false)}</div>
                  <div className="min-w-[160px] flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button onClick={() => openTicker(f.ticker)} className="num text-[13px] font-semibold hover:text-accent">{f.ticker}</button>
                      <span className={clsx("rounded px-1 text-[9px] font-bold", TYPE_COLOR[f.type])}>{f.type}</span>
                      {f.hasNews && <span className="rounded bg-info/20 px-1 text-[9px] font-bold text-info">NEWS</span>}
                      <Tags tags={f.tags} max={2} />
                    </div>
                    <div className="truncate text-[11px] text-muted">{f.issuer}</div>
                    <div className="text-[11px]"><span className="font-medium">{f.insider}</span> <span className="text-faint">· {f.role}</span></div>
                  </div>
                  <div className="w-[150px] text-right text-[11px] leading-tight">
                    <div className={clsx("num font-semibold", f.ad === "A" ? "text-up" : "text-down")}>{f.shares > 0 ? "+" : ""}{big(f.shares)} sh</div>
                    {f.avgPrice != null && <div className="num text-muted">@ {price(f.avgPrice)} · {money(f.value || null)}</div>}
                    <div className="text-faint">{f.fills > 1 ? `${f.fills} fills · ` : ""}{f.tradeFrom === f.tradeTo ? f.tradeFrom : `${f.tradeFrom} → ${f.tradeTo}`}</div>
                  </div>
                  <div className="w-[110px] text-right text-[11px] leading-tight">
                    <div className="text-faint">holds after</div>
                    <div className="num">{big(f.holdsAfter)}</div>
                    {f.holdsChangePct != null && <div className={clsx("num", f.holdsChangePct >= 0 ? "text-up" : "text-down")}>{f.holdsChangePct >= 0 ? "+" : ""}{f.holdsChangePct.toFixed(1)}%</div>}
                  </div>
                  <div className="w-[70px] text-right text-[11px]">
                    <div className="num">{price(f.price)}</div>
                    <a href={f.url} target="_blank" rel="noreferrer" className="text-faint hover:text-accent">SEC <ExternalLink size={10} className="inline" /></a>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel className="p-3">
            <div className="mb-2 text-[10px] font-bold tracking-wide text-muted">MOST BOUGHT</div>
            {(data?.mostBought ?? []).length === 0 ? <div className="text-[11px] text-faint">No open-market buys yet.</div> : data!.mostBought.map((m) => (
              <button key={m.s} onClick={() => openTicker(m.s)} className="flex w-full items-center justify-between py-1 text-[12px] hover:text-accent">
                <span className="num font-semibold">{m.s}</span><span className="text-faint">{m.insiders} insider{m.insiders > 1 ? "s" : ""}</span><span className="num text-up">{money(m.value)}</span>
              </button>
            ))}
          </Panel>
          <Panel className="p-3">
            <div className="mb-2 text-[10px] font-bold tracking-wide text-muted">CLUSTER BUYING <span className="font-normal text-faint">· 2+ insiders this week</span></div>
            {(data?.clusters ?? []).length === 0 ? <div className="text-[11px] text-faint">None this week.</div> : data!.clusters.map((c) => (
              <div key={c.s} className="py-1 text-[12px]"><button onClick={() => openTicker(c.s)} className="num font-semibold hover:text-accent">{c.s}</button> <span className="text-accent">{c.n} insiders</span><div className="truncate text-[10px] text-faint">{c.names.join(", ")}</div></div>
            ))}
          </Panel>
          <Panel className="p-3">
            <div className="mb-2 text-[10px] font-bold tracking-wide text-muted">WHO IS BUYING</div>
            {Object.entries(data?.who ?? {}).map(([k, v]) => (
              <div key={k} className="mb-1.5 text-[12px]">
                <div className="flex justify-between"><span>{k}</span><span className="num text-faint">{v}</span></div>
                <Bar value={v} max={Math.max(1, data?.whoTotal ?? 1)} />
              </div>
            ))}
          </Panel>
        </div>
      </div>
    </div>
  );
}
