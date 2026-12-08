"use client";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useApi } from "@/lib/api";
import type { Row } from "@/lib/types";
import { DASH } from "@/lib/format";
import { DataTable, Panel, Pct, Bar, ColumnsButton, useHiddenCols, ShowingCount, useWatchlist, DataNotice, StatCard, type Col } from "@/components/ui";
import { tickerCol, rvolCol, chgCol, volumeCol, emaCol, pdBarCol, sparkCol } from "@/components/columns";

type Card = { symbol: string; name: string; chg: number | null; rvol: number | null; score: number | null; members: number; beating: number | null; advancing: number | null };
type Resp = {
  cards: Card[]; rows: Row[]; total: number; chips: { id: string; label: string; chg: number | null }[];
  advancing: number; advancingPdh: number; declining: number; decliningPdl: number;
};

export default function HeatMap() {
  const [etf, setEtf] = useState("all");
  const [sort, setSort] = useState("rvol");
  const [dir, setDir] = useState("desc");
  const [hidden, setHidden] = useHiddenCols("heatmap");
  const watch = useWatchlist();
  const { data } = useApi<Resp>(`/api/heatmap?etf=${etf}&sort=${sort}&dir=${dir}`, ["market"]);
  const cards = data?.cards ?? [];
  const [hero, ...rest] = cards;

  const cols = useMemo(() => {
    const t = tickerCol<Row>(watch, { showChg: true });
    const sym: Col<Row> = { ...t, label: "Symbol", render: (r) => (
      <div>
        {t.render(r)}
        {r.sector && <span className="mt-1 inline-block rounded bg-info/15 px-1 text-[9px] font-semibold text-info">{r.sector}</span>}
      </div>
    ) };
    const themes: Col<Row> = { id: "themes", group: "THEMES", label: "Themes", mobile: true, render: (r) => r.themes.length ? (
      <div className="flex flex-wrap gap-1">{r.themes.map((x) => <span key={x} className="rounded bg-accent/25 px-1 text-[9px] font-bold text-accent">{x}</span>)}</div>
    ) : <span className="text-faint">{DASH}</span> };
    const d5: Col<Row> = { id: "chg5d", group: "MOMENTUM", label: "5D", sort: "chg5d", render: (r) => <Pct v={r.chg5d} digits={1} /> };
    const headline: Col<Row> = { id: "headline", group: "NEWS", label: "Headline", width: "220px", render: (r) => r.news ? <span className="line-clamp-2 text-[11px]">{r.news.headline}</span> : <span className="text-[11px] italic text-faint">No news</span> };
    return [sym, themes, { ...rvolCol<Row>(), group: "MOMENTUM" }, chgCol<Row>(), d5, volumeCol<Row>(), emaCol<Row>(), pdBarCol<Row>(), headline, sparkCol<Row>("1D intraday")];
  }, [watch]);

  const onSort = (k: string) => { if (k === sort) setDir(dir === "desc" ? "asc" : "desc"); else { setSort(k); setDir("desc"); } };
  const explain = (c?: Card) =>
    !c ? "" : [
      c.beating != null && `${c.beating} of ${c.members} holdings beating the market`,
      c.advancing != null && `${c.advancing} advancing`,
      c.rvol != null && `RVOL ${c.rvol.toFixed(1)}× on the ETF`,
    ].filter(Boolean).join(", ");

  return (
    <div className="flex flex-col gap-3">
      <DataNotice />
      <Panel className="p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          {hero && (
            <button onClick={() => setEtf(hero.symbol)} className="row-span-2 rounded-xl border border-accent/30 bg-gradient-to-br from-accent/25 to-accent/5 p-3 text-left sm:col-span-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-accent">Top mover</div>
              <div className="mt-1 flex justify-between"><span className="num text-[15px] font-semibold">{hero.symbol}</span><Pct v={hero.chg} className="text-[15px]" /></div>
              <div className="flex justify-between text-[12px] text-muted"><span>{hero.name}</span><span className="num text-accent">Score {hero.score ?? DASH}</span></div>
              <p className="mt-3 text-[11px] text-muted">Biggest move on the board today — {explain(hero) || "holdings data loading"}.</p>
            </button>
          )}
          {rest.map((c, i) => (
            <button key={c.symbol} onClick={() => setEtf(c.symbol)} className={clsx("rounded-xl border p-3 text-left hover:bg-raised/40", etf === c.symbol ? "border-accent/60" : "border-line")}>
              <div className="flex justify-between"><span className="num text-[13px] font-semibold">{c.symbol} <Pct v={c.chg} className="text-[12px]" /></span><span className="num text-[10px] text-faint">#{i + 2}</span></div>
              <div className="text-[11px] text-muted">{c.name}</div>
              <div className="mt-3 flex items-center gap-2"><Bar value={c.score} max={100} /><span className="num text-[11px] text-accent">{c.score ?? DASH}</span></div>
            </button>
          ))}
        </div>
        <p className="mt-2 text-right text-[10px] text-faint">Ranked by today&apos;s % change. The bar under each card is its Rotation Score. Click a card to filter.</p>
      </Panel>

      <Panel className="grid grid-cols-2 divide-x divide-line">
        <StatCard icon={<TrendingUp size={15} className="text-up" />} color="text-up" value={data?.advancing ?? DASH} label="Advancing" sub={`${data?.advancingPdh ?? DASH} breaking PDH`} />
        <StatCard icon={<TrendingDown size={15} className="text-down" />} color="text-down" value={data?.declining ?? DASH} label="Declining" sub={`${data?.decliningPdl ?? DASH} breaking PDL`} />
      </Panel>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <div className="flex flex-wrap gap-1">
            {(data?.chips ?? []).map((c) => (
              <button key={c.id} onClick={() => setEtf(c.id)} className={clsx("flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px]", etf === c.id ? "bg-accent/20 font-semibold" : "text-muted hover:text-fg")}>
                {c.label} <Pct v={c.chg} className="text-[10px]" />
              </button>
            ))}
            {etf !== "all" && !data?.chips.some((c) => c.id === etf) && (
              <button onClick={() => setEtf("all")} className="rounded-lg bg-accent/20 px-2 py-1 text-[11px] font-semibold">{etf} ✕</button>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ColumnsButton cols={cols.map((c) => ({ id: c.id, label: c.label }))} hidden={hidden} setHidden={setHidden} />
            <ShowingCount showing={data?.rows.length ?? 0} scanned={data?.total ?? 0} />
          </div>
        </div>
        <DataTable cols={cols} rows={data?.rows ?? []} hidden={hidden} sort={sort} dir={dir} onSort={onSort} />
      </Panel>
    </div>
  );
}
