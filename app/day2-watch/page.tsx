"use client";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useApi } from "@/lib/api";
import type { Row } from "@/lib/types";
import { big, price, pct, DASH } from "@/lib/format";
import { DataTable, Panel, Tabs, FiltersButton, FILTER_FIELDS, ColumnsButton, useHiddenCols, ShowingCount, useWatchlist, DataNotice, Bar, CategoryPill, Sparkline, type Col, type FilterVals } from "@/components/ui";
import { tickerCol } from "@/components/columns";
import { DEFAULT_FILTERS } from "@/config/settings";

type DRow = Row & {
  score: number | null; rangePos: number | null; bias: string | null; movedLabel: string;
  lastNews: { headline: string; category: string } | null; spark5: { c: number; v: number }[];
};
type Resp = {
  long: DRow[]; short: DRow[]; showing: number; tracked: number; counts: Record<string, number>;
  stats: { strongDay1: number; inside: number; outside: number; day2: number; day3: number };
};

const TABS = [
  { id: "all", label: "All" }, { id: "outside", label: "Outside Day" }, { id: "inside", label: "Inside Day" },
  { id: "long", label: "Long Side" }, { id: "short", label: "Short Side" }, { id: "day2", label: "Day 2" }, { id: "day3", label: "Day 3+" },
];

const STATUS_COLOR: Record<string, string> = {
  Confirmed: "bg-up/20 text-up", Watch: "bg-warn/20 text-warn", Broke: "bg-down/20 text-down", Inside: "bg-info/20 text-info", Flat: "bg-raised text-muted",
};

function DayDots({ day, side }: { day: number; side: "long" | "short" }) {
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3].map((d) => (
        <span key={d} className={clsx("h-2 w-2 rounded-full", d <= day ? (side === "long" ? "bg-up" : "bg-down") : "bg-line")} />
      ))}
      <span className="ml-1 text-[11px] font-semibold">{day >= 3 ? "Day 3+" : `Day ${day}`}</span>
    </div>
  );
}

export default function Day2() {
  const [tab, setTab] = useState("all");
  const [filters, setFilters] = useState<FilterVals>({ ...DEFAULT_FILTERS.day2 });
  const [hidden, setHidden] = useHiddenCols("day2");
  const watch = useWatchlist();
  const qs = new URLSearchParams({ tab, ...Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, String(v)])) });
  const { data } = useApi<Resp>(`/api/day2?${qs}`, ["market", "news", "user"]);

  const cols = useMemo<Col<DRow>[]>(() => [
    tickerCol<DRow>(watch, { showChg: true }),
    { id: "day", group: "SETUP", label: "Day", sub: "since the big move", mobile: true, render: (r) => r.day2 ? (
      <div>
        <DayDots day={r.day2.day} side={r.day2.side} />
        <div className="mt-1 flex items-center gap-1">
          <span className={clsx("rounded px-1 text-[9px] font-bold uppercase", STATUS_COLOR[r.day2.status] ?? "bg-raised text-muted")}>{r.day2.status}</span>
          <span className="text-[10px] text-faint">moved {r.movedLabel}</span>
        </div>
      </div>
    ) : DASH },
    { id: "trend", group: "SETUP", label: "Trend", sub: "where it sits in yesterday's range", render: (r) => r.rangePos == null ? <span className="text-faint">{DASH}</span> : (
      <div className="w-[90px]">
        <div className={clsx("text-[11px] font-semibold", r.bias === "Bullish" ? "text-up" : r.bias === "Bearish" ? "text-down" : "text-muted")}>{r.bias}</div>
        <Bar value={Math.max(0, Math.min(1, r.rangePos)) * 100} max={100} color={r.bias === "Bullish" ? "bg-up" : r.bias === "Bearish" ? "bg-down" : "bg-muted"} />
      </div>
    ) },
    { id: "score", group: "SETUP", label: "Setup Score", sub: "levels 40 · volume 35 · news 25", mobile: true, render: (r) => r.score == null ? <span className="text-faint">{DASH}</span> : (
      <div className="flex w-[90px] items-center gap-2"><span className="num font-semibold text-accent">{r.score}</span><Bar value={r.score} max={100} /></div>
    ) },
    { id: "vol", group: "VOLUME", label: "Volume", sub: "today vs average", sort: "rvol", render: (r) => (
      <div className="leading-tight"><div className="num">{big(r.vol)}</div><div className={clsx("num text-[11px]", (r.rvol ?? 0) >= 1.5 ? "text-accent" : "text-muted")}>{r.rvol != null ? `${r.rvol.toFixed(1)}× avg` : DASH}</div></div>
    ) },
    { id: "support", group: "LEVELS", label: "Support", sub: "yesterday's low", render: (r) => (
      <div className="leading-tight"><div className="num">{price(r.pdl)}</div><div className="num text-[11px] text-muted">{r.price != null && r.pdl ? pct(((r.price - r.pdl) / r.pdl) * 100) : DASH}</div></div>
    ) },
    { id: "resist", group: "LEVELS", label: "Resistance", sub: "yesterday's high", render: (r) => (
      <div className="leading-tight"><div className="num">{price(r.pdh)}</div><div className="num text-[11px] text-muted">{r.price != null && r.pdh ? pct(((r.price - r.pdh) / r.pdh) * 100) : DASH}</div></div>
    ) },
    { id: "news", group: "NEWS", label: "News", sub: "last 4 days", width: "220px", render: (r) => r.lastNews ? (
      <div className="flex flex-col gap-1"><CategoryPill c={r.lastNews.category} /><span className="line-clamp-2 text-[11px]">{r.lastNews.headline}</span></div>
    ) : <span className="text-[11px] italic text-faint">No news</span> },
    { id: "since", group: "MOMENTUM", label: "Since Trigger", sub: "from the big-move close", mobile: true, render: (r) => (
      <span className={clsx("num font-semibold", (r.day2?.sinceTrigger ?? 0) >= 0 ? "text-up" : "text-down")}>{pct(r.day2?.sinceTrigger)}</span>
    ) },
    { id: "spark5", group: "CHART", label: "5 Day", sub: "daily closes", render: (r) => r.spark5.length > 1 ? <Sparkline data={r.spark5.map((x) => x.c)} /> : <span className="text-faint">{DASH}</span> },
  ], [watch]);

  const st = data?.stats;
  const stat = (label: string, v: number | undefined, sub: string, t: string) => (
    <button onClick={() => setTab(t)} className="flex-1 px-4 py-3 text-left hover:bg-raised/40">
      <div className="num text-[20px] font-semibold">{v ?? DASH}</div>
      <div className="text-[11px] font-semibold">{label}</div>
      <div className="text-[10px] text-faint">{sub}</div>
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <DataNotice />
      <Panel className="flex flex-wrap divide-x divide-line">
        {stat("Strong Day 1", st?.strongDay1, "big move today — watch tomorrow", "all")}
        {stat("Day 2", st?.day2, "the follow-through day", "day2")}
        {stat("Day 3+", st?.day3, "still running", "day3")}
        {stat("Inside", st?.inside, "pausing inside yesterday", "inside")}
        {stat("Outside", st?.outside, "broke both sides", "outside")}
      </Panel>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs tabs={TABS} value={tab} onChange={setTab} counts={data?.counts} />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <FiltersButton value={filters} onChange={setFilters} fields={[FILTER_FIELDS.minPrice, FILTER_FIELDS.minVol, FILTER_FIELDS.minMcap]} />
            <ColumnsButton cols={cols.map((c) => ({ id: c.id, label: c.label }))} hidden={hidden} setHidden={setHidden} />
            <ShowingCount showing={data?.showing ?? 0} scanned={data?.tracked ?? 0} word="tracked" />
          </div>
        </div>
        <p className="border-b border-line px-4 py-2 text-[11px] text-muted">
          A <b>Day 1</b> is a move of 8%+ on 1.5× normal volume. Day 2 and Day 3 track whether it follows through. Confirmed = trading through the Day 1 extreme; Broke = lost it.
        </p>
        <DataTable cols={cols} rows={[]} hidden={hidden}
          direction={(r) => (r.day2?.side === "long" ? 1 : -1)}
          sections={[
            { title: <span className="flex items-center gap-1 text-up"><ArrowUp size={12} /> LONG SIDE · {data?.long.length ?? 0}</span>, rows: data?.long ?? [] },
            { title: <span className="flex items-center gap-1 text-down"><ArrowDown size={12} /> SHORT SIDE · {data?.short.length ?? 0}</span>, rows: data?.short ?? [] },
          ]}
          empty={<div className="p-8 text-center text-[13px] text-muted">No multi-day setups yet. They appear after a stock makes a big Day 1 move.</div>} />
      </Panel>
    </div>
  );
}
