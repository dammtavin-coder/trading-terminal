"use client";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { TrendingUp, TrendingDown, Activity, Star, List, SlidersHorizontal } from "lucide-react";
import { useApi } from "@/lib/api";
import type { Row } from "@/lib/types";
import { pct as fPct, mult } from "@/lib/format";
import { DataTable, Panel, StatCard, Tabs, FiltersButton, FILTER_FIELDS, ColumnsButton, useHiddenCols, ShowingCount, SearchBox, useWatchlist, DataNotice, Pct, Sparkline, Tags, TickerLink, type FilterVals } from "@/components/ui";
import { tickerCol, newsCol, rvolCol, chgCol, gapCol, pmRangeCol, pdLevelCol, sparkCol, volumeCol } from "@/components/columns";
import { DEFAULT_FILTERS } from "@/config/settings";
import { SCANNER_TABS } from "@/lib/tabs";
import { LevelsView } from "@/components/LevelsView";


type Resp = {
  rows: Row[]; total: number; scanned: number; counts: Record<string, number>;
  stats: { bullish: number; bullishAll: number; bearish: number; bearishAll: number; topRvol: { s: string; name: string; rvol: number } | null; topMover: { s: string; chg: number; tags: string[] } | null };
};

export default function Scanner() {
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("rvol");
  const [dir, setDir] = useState("desc");
  const [view, setView] = useState<"list" | "grid">("list");
  const [filters, setFilters] = useState<FilterVals>(DEFAULT_FILTERS.scanner);
  const [hidden, setHidden] = useHiddenCols("scanner");
  const watch = useWatchlist();
  const qs = new URLSearchParams({ tab, q, sort, dir, ...Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, String(v)])) });
  const { data } = useApi<Resp>(`/api/scanner?${qs}`, ["market", "news", "user"]);

  const cols = useMemo(() => [
    tickerCol<Row>(watch), newsCol<Row>(), { ...rvolCol<Row>(), group: "PRE-MARKET" }, chgCol<Row>("PRE-MARKET"), gapCol<Row>("PRE-MARKET"),
    pmRangeCol<Row>(), pdLevelCol<Row>(), sparkCol<Row>(), volumeCol<Row>(),
  ], [watch]);
  const onSort = (k: string) => { if (k === sort) setDir(dir === "desc" ? "asc" : "desc"); else { setSort(k); setDir("desc"); } };
  const st = data?.stats;

  return (
    <div className="flex flex-col gap-3">
      <DataNotice />
      <Panel className="overflow-hidden">
        <div className="grid grid-cols-2 divide-line border-b border-line lg:grid-cols-4 lg:divide-x">
          <StatCard icon={<TrendingUp size={15} className="text-up" />} color="text-up" value={st?.bullish ?? "—"} label="Bullish signals" sub={`${st?.bullishAll ?? "—"} breaking PDH`} />
          <StatCard icon={<TrendingDown size={15} className="text-down" />} color="text-down" value={st?.bearish ?? "—"} label="Bearish signals" sub={`${st?.bearishAll ?? "—"} breaking PDL`} />
          <StatCard icon={<Activity size={15} className="text-info" />} color="text-info" value={mult(st?.topRvol?.rvol)} label="Top RVOL" sub={st?.topRvol ? `${st.topRvol.s} · ${st.topRvol.name}` : "—"} />
          <StatCard icon={<Star size={15} className="text-warn" />} color={(st?.topMover?.chg ?? 0) >= 0 ? "text-up" : "text-down"} value={fPct(st?.topMover?.chg)} label="Top mover" sub={st?.topMover ? `${st.topMover.s} · ${st.topMover.tags[0] ?? ""}` : "—"} />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs tabs={SCANNER_TABS} value={tab} onChange={setTab} counts={data?.counts} />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} />
            <FiltersButton value={filters} onChange={setFilters} fields={[FILTER_FIELDS.minPrice, FILTER_FIELDS.minMcap, FILTER_FIELDS.minVol, FILTER_FIELDS.minRvol]} />
            <div className="flex rounded-lg border border-line">
              <button aria-label="List view" title="List view" onClick={() => setView("list")} className={clsx("p-1.5", view === "list" ? "bg-accent/20 text-accent" : "text-muted")}><List size={14} /></button>
              <button aria-label="Levels view" title="Levels view" onClick={() => setView("grid")} className={clsx("p-1.5", view === "grid" ? "bg-accent/20 text-accent" : "text-muted")}><SlidersHorizontal size={14} /></button>
            </div>
            <ColumnsButton cols={cols.map((c) => ({ id: c.id, label: c.label }))} hidden={hidden} setHidden={setHidden} />
            <ShowingCount showing={data?.total ?? 0} scanned={data?.scanned ?? 0} />
          </div>
        </div>

        {view === "list" ? (
          <DataTable cols={cols} rows={data?.rows ?? []} hidden={hidden} sort={sort} dir={dir} onSort={onSort} />
        ) : (
          <LevelsView rows={data?.rows ?? []} watch={watch} />
        )}
      </Panel>
    </div>
  );
}
