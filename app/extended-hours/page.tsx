"use client";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useApi } from "@/lib/api";
import { useLive } from "@/lib/live";
import type { Row } from "@/lib/types";
import { big, price, DASH, pct as fPct, etClockShort } from "@/lib/format-ext";
import { DataTable, Panel, Tabs, FiltersButton, FILTER_FIELDS, ColumnsButton, useHiddenCols, ShowingCount, SearchBox, useWatchlist, DataNotice, Bar, RangeBar, Pct, type Col, type FilterVals } from "@/components/ui";
import { tickerCol, newsCol, rvolCol, pdBarCol, sparkCol } from "@/components/columns";
import { DEFAULT_FILTERS } from "@/config/settings";
import { SCANNER_TABS } from "@/lib/tabs";
import { MARKET_STATE_LABEL } from "@/lib/market-time";

type XRow = Row & { extPct: number | null; extVol: number | null };
type Resp = {
  session: string; rows: XRow[]; total: number; scanned: number; counts: Record<string, number>;
  stats: { gainer?: { s: string; pct: number; vol: number }; loser?: { s: string; pct: number; vol: number }; outside: number; inside: number; gapUp: number; gapUpNews: number; gapDown: number; gapDownNews: number; day2: number };
};

export default function Extended() {
  const live = useLive();
  const [clock, setClock] = useState("");
  useEffect(() => { const t = () => setClock(etClockShort()); t(); const id = setInterval(t, 15_000); return () => clearInterval(id); }, []);
  const [session, setSession] = useState<"pre" | "after" | "all" | null>(null);
  const sess = session ?? (live.state === "pre" ? "pre" : "after");
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("ext");
  const [dir, setDir] = useState("desc");
  const [filters, setFilters] = useState<FilterVals>({ ...DEFAULT_FILTERS.extended, minExtVol: 10_000 });
  const [hidden, setHidden] = useHiddenCols("extended");
  const watch = useWatchlist();
  const qs = new URLSearchParams({ session: sess, tab, q, sort, dir, ...Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, String(v)])) });
  const { data } = useApi<Resp>(`/api/extended?${qs}`, ["market", "news", "user"]);
  const label = sess === "pre" ? "PM" : sess === "after" ? "AH" : "EXT";

  const cols = useMemo<Col<XRow>[]>(() => [
    tickerCol<XRow>(watch, { badge: label }),
    newsCol<XRow>(),
    { ...rvolCol<XRow>(), group: "VOLUME" },
    {
      id: "ext", group: sess === "pre" ? "PRE-MARKET" : "AFTER-HOURS", label: `${label} %`, sub: sess === "pre" ? "vs prev close" : "vs that day's close", sort: "ext", mobile: true,
      render: (r) => (
        <div className="flex items-center gap-2">
          <Pct v={r.extPct} className="font-semibold" />
          <Bar value={Math.abs(r.extPct ?? 0)} max={10} color={(r.extPct ?? 0) >= 0 ? "bg-up" : "bg-down"} className="max-w-[70px]" />
        </div>
      ),
    },
    { id: "extvol", group: "VOLUME", label: `${label} Vol`, sub: sess === "pre" ? "since 4:00 AM" : "since the bell", mobile: true, render: (r) => <span className="num">{big(r.extVol)} <span className="text-[9px] text-faint">{label}</span></span> },
    pdBarCol<XRow>(),
    {
      id: "range", group: "LEVELS", label: `${label} Range`, sub: `${label} Low → Current → ${label} High`, width: "180px",
      render: (r) => sess === "pre" ? <RangeBar price={r.price} low={r.pml} high={r.pmh} labels compact /> : <RangeBar price={r.price} low={r.ahLow} high={r.ahHigh} labels compact />,
    },
    {
      id: "or", group: "LEVELS", label: "Opening Range High", sub: "First 30 min",
      render: (r) => r.orHigh == null ? <span className="text-faint">{DASH}</span> : (
        <div className="leading-tight">
          <div className="num">{price(r.orHigh)}</div>
          <div className={clsx("text-[9px] font-bold", (r.orDist ?? 0) >= 0 ? "text-up" : "text-down")}>{(r.orDist ?? 0) >= 0 ? "▲ ABOVE OR" : "▼ BELOW OR"}</div>
          <div className="num text-[11px] text-muted">{fPct(r.orDist)}</div>
        </div>
      ),
    },
    sparkCol<XRow>("vs prev close"),
  ], [watch, sess, label]);

  const onSort = (k: string) => { if (k === sort) setDir(dir === "desc" ? "asc" : "desc"); else { setSort(k); setDir("desc"); } };
  const st = data?.stats;
  const stateLabel = live.state ? MARKET_STATE_LABEL[live.state] : "";

  return (
    <div className="flex flex-col gap-3">
      <DataNotice />
      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs tabs={[{ id: "pre", label: "Pre-Market" }, { id: "after", label: "After-Hours" }, { id: "all", label: "All Sessions" }]} value={sess} onChange={(v) => setSession(v as "pre" | "after" | "all")} />
          <div className="ml-auto text-[11px] text-muted">● {stateLabel} <span className="num text-fg">{clock}</span> ET <span className="text-faint">· Pre-market opens 4:00 AM</span></div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-2.5 text-[11px]">
          <div className="flex items-center gap-2"><ArrowUp size={14} className="text-up" /><span className="num font-semibold">{st?.gainer?.s ?? DASH}</span><Pct v={st?.gainer?.pct} /><span className="text-faint">· {big(st?.gainer?.vol)} {label} vol</span></div>
          <div className="flex items-center gap-2"><ArrowDown size={14} className="text-down" /><span className="num font-semibold">{st?.loser?.s ?? DASH}</span><Pct v={st?.loser?.pct} /><span className="text-faint">· {big(st?.loser?.vol)} {label} vol</span></div>
          <div><span className="font-bold">OUTSIDE</span> <span className="num text-accent">{st?.outside ?? DASH}</span> <span className="text-faint">through PDH / PDL</span></div>
          <div><span className="font-bold">INSIDE DAY</span> <span className="num text-accent">{st?.inside ?? DASH}</span> <span className="text-faint">consolidating</span></div>
          <div><span className="font-bold">GAPPING UP</span> <span className="num text-up">{st?.gapUp ?? DASH}</span> <span className="rounded bg-accent/20 px-1 text-accent">{st?.gapUpNews ?? 0} news</span></div>
          <div><span className="font-bold">GAPPING DOWN</span> <span className="num text-down">{st?.gapDown ?? DASH}</span> <span className="rounded bg-accent/20 px-1 text-accent">{st?.gapDownNews ?? 0} news</span></div>
          <button onClick={() => setTab("day2")} className="ml-auto rounded-lg border border-line px-2 py-1 font-bold">MULTI-DAY TRACKER <span className="text-accent">— Day 2/3 · {st?.day2 ?? 0}</span></button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs tabs={SCANNER_TABS} value={tab} onChange={setTab} counts={data?.counts} />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} />
            <FiltersButton value={filters} onChange={setFilters} fields={[FILTER_FIELDS.minPrice, { ...FILTER_FIELDS.minVol, label: "Min average daily volume" }, FILTER_FIELDS.minMcap, FILTER_FIELDS.minExtVol]} />
            <ColumnsButton cols={cols.map((c) => ({ id: c.id, label: c.label }))} hidden={hidden} setHidden={setHidden} />
            <ShowingCount showing={data?.total ?? 0} scanned={data?.scanned ?? 0} />
          </div>
        </div>
        <DataTable cols={cols} rows={data?.rows ?? []} hidden={hidden} sort={sort} dir={dir} onSort={onSort} direction={(r) => r.extPct}
          empty={<div className="p-8 text-center text-[13px] text-muted">No {sess === "pre" ? "pre-market" : "after-hours"} movers match these filters yet{sess === "pre" ? " — pre-market opens 4:00 AM ET." : "."}</div>} />
      </Panel>
    </div>
  );
}
