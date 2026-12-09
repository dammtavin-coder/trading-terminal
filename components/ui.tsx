"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Star, SlidersHorizontal, Columns3, ArrowDown, ArrowUp, X } from "lucide-react";
import { TAG_HELP } from "@/lib/tags";
import { useSettings } from "@/lib/settings";
import { useLive } from "@/lib/live";
import { post } from "@/lib/api";
import { price as fPrice, pct as fPct, tone, DASH, big } from "@/lib/format";

// ---------------------------------------------------------------- tags with explanations
const TAG_STYLE: Record<string, string> = {
  "Above PDH": "border-up/40 bg-up/10 text-up",
  "Above PMH": "border-up/40 bg-up/10 text-up",
  "Below PDL": "border-down/40 bg-down/10 text-down",
  "Below PML": "border-down/40 bg-down/10 text-down",
  "Large Gap": "border-warn/40 bg-warn/10 text-warn",
  News: "border-info/40 bg-info/10 text-info",
  WIIM: "border-info/40 bg-info/10 text-info",
  DEAL: "border-accent/40 bg-accent/10 text-accent",
  EARN: "border-warn/40 bg-warn/10 text-warn",
  FDA: "border-info/40 bg-info/10 text-info",
  LEGAL: "border-down/40 bg-down/10 text-down",
  NEWS: "border-line bg-raised text-muted",
  "Day 2": "border-accent/40 bg-accent/10 text-accent",
  "Day 3+": "border-accent/40 bg-accent/10 text-accent",
  AH: "border-info/30 bg-info/10 text-info",
};

export function Tag({ t, className }: { t: string; className?: string }) {
  const [s] = useSettings();
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const help = s.tagHelp ? TAG_HELP[t] : undefined;
  const start = () => { if (help) timer.current = setTimeout(() => setOpen(true), 450); };
  const end = () => { if (timer.current) clearTimeout(timer.current); setOpen(false); };
  return (
    <span
      className={clsx("relative inline-flex select-none items-center whitespace-nowrap rounded border px-1.5 py-px text-[10px] font-semibold leading-4", TAG_STYLE[t] || "border-line bg-raised text-muted", className)}
      onMouseEnter={start} onMouseLeave={end} onTouchStart={start} onTouchEnd={end} onContextMenu={(e) => help && e.preventDefault()}
    >
      {t}
      {open && help && (
        <span className="absolute bottom-full left-0 z-50 mb-1.5 w-56 whitespace-normal rounded-lg border border-line bg-panel p-2 text-[11px] font-normal leading-snug text-fg shadow-xl">
          {help}
        </span>
      )}
    </span>
  );
}

const HIDDEN_TAGS = new Set(["Large Gap"]); // used for the Gap tab, not shown as a chip
export function Tags({ tags: all, max = 3 }: { tags: string[]; max?: number }) {
  const tags = all.filter((t) => !HIDDEN_TAGS.has(t));
  if (!tags.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {tags.slice(0, max).map((t) => <Tag key={t} t={t} />)}
      {tags.length > max && <span className="text-[10px] text-faint">+{tags.length - max}</span>}
    </div>
  );
}

export function CategoryPill({ c }: { c: string }) {
  const map: Record<string, string> = {
    Legal: "bg-down/15 text-down border-down/30", "M&A": "bg-accent/15 text-accent border-accent/30", Earnings: "bg-accent/15 text-accent border-accent/30",
    Analyst: "bg-info/15 text-info border-info/30", Offering: "bg-warn/15 text-warn border-warn/30", Product: "bg-up/15 text-up border-up/30",
    Dividend: "bg-up/15 text-up border-up/30", Corporate: "bg-raised text-muted border-line", FDA: "bg-info/15 text-info border-info/30",
    Deal: "bg-up/15 text-up border-up/30", News: "bg-warn/15 text-warn border-warn/30",
  };
  return <span className={clsx("rounded border px-1.5 py-px text-[10px] font-semibold", map[c] || map.News)}>{c}</span>;
}

// ---------------------------------------------------------------- numbers & small charts
export function Pct({ v, className, digits }: { v: number | null | undefined; className?: string; digits?: number }) {
  return <span className={clsx("num", tone(v), className)}>{fPct(v, digits)}</span>;
}

export function Sparkline({ data, w = 70, h = 22, color }: { data: number[]; w?: number; h?: number; color?: string }) {
  if (!data || data.length < 2) return <span className="text-faint">{DASH}</span>;
  const min = Math.min(...data), max = Math.max(...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => `${((i / (data.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`).join(" ");
  const up = data[data.length - 1] >= data[0];
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline points={pts} fill="none" stroke={color || (up ? "rgb(var(--up))" : "rgb(var(--down))")} strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

/** horizontal bar under a number (RVOL, scores) */
export function Bar({ value, max, color = "bg-accent", className }: { value: number | null; max: number; color?: string; className?: string }) {
  const w = value == null ? 0 : Math.max(2, Math.min(100, (value / max) * 100));
  return (
    <div className={clsx("h-1 w-full overflow-hidden rounded-full bg-raised", className)}>
      <div className={clsx("h-full rounded-full", color)} style={{ width: `${w}%` }} />
    </div>
  );
}

/** PDL ───●─── PDH bar with Bullish/Bearish label */
export function RangeBar({ price, low, high, labels = true, compact }: { price: number | null; low: number | null; high: number | null; labels?: boolean; compact?: boolean }) {
  if (price == null || low == null || high == null || high <= low) return <span className="text-faint">{DASH}</span>;
  const pos = (price - low) / (high - low);
  const x = Math.max(0, Math.min(1, pos)) * 100;
  const bull = pos >= 0.5;
  return (
    <div className={clsx("w-full", compact ? "min-w-[90px]" : "min-w-[140px]")}>
      {labels && (
        <div className="num mb-1 flex justify-between text-[11px]">
          <span className="text-down">{fPrice(low)}</span>
          <span className="text-up">{fPrice(high)}</span>
        </div>
      )}
      <div className="relative h-1.5 rounded-full bg-raised">
        <div className={clsx("absolute inset-y-0 left-0 rounded-full", bull ? "bg-up/70" : "bg-down/70")} style={{ width: `${x}%` }} />
        <div className={clsx("absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card", bull ? "bg-up" : "bg-down")} style={{ left: `${x}%` }} />
      </div>
      {labels && (
        <div className={clsx("mt-1 text-[10px] font-semibold", bull ? "text-up" : "text-down")}>
          {bull ? "BULLISH ↑" : "BEARISH ↓"} <span className="num">{fPrice(price)}</span>
        </div>
      )}
    </div>
  );
}

/** "Bearish · Below PML $365.91" style level summary */
export function LevelCell({ price, high, low, hiLabel, loLabel }: { price: number | null; high: number | null; low: number | null; hiLabel: string; loLabel: string }) {
  if (price == null || high == null || low == null) return <span className="text-faint">{DASH}</span>;
  const above = price > high, below = price < low;
  return (
    <div className="leading-tight">
      <div className={clsx("text-[11px] font-semibold", above ? "text-up" : below ? "text-down" : "text-fg")}>{above ? "▲ Bullish" : below ? "▼ Bearish" : "↔ Inside Range"}</div>
      <div className="num text-[11px] text-muted">
        {above ? `Above ${hiLabel} ${fPrice(high)}` : below ? `Below ${loLabel} ${fPrice(low)}` : `${fPrice(low)} – ${fPrice(high)}`}
      </div>
    </div>
  );
}

export function Dot({ state }: { state: "up" | "down" | "flat" | null }) {
  return <span className={clsx("inline-block h-2 w-2 rounded-full", state === "up" ? "bg-up" : state === "down" ? "bg-down" : state === "flat" ? "bg-muted" : "bg-raised")} />;
}

// ---------------------------------------------------------------- ticker cell & watchlist star
export function useWatchlist() {
  const { versions } = useLive();
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/watchlist").then((r) => r.json()).then((j) => setList(j.symbols || [])).catch(() => {});
  }, [versions.user]);
  return list;
}

export function Star_({ symbol, on }: { symbol: string; on: boolean }) {
  const [s] = useSettings();
  return (
    <button
      aria-label={on ? "Remove from watchlist" : "Add to watchlist"}
      onClick={async (e) => {
        e.stopPropagation();
        if (on && s.askBeforeRemoving && !confirm(`Remove ${symbol} from your watchlist?`)) return;
        await post("/api/watchlist", { symbol, remove: on });
      }}
      className={clsx("shrink-0", on ? "text-warn" : "text-faint hover:text-muted")}
    >
      <Star size={13} fill={on ? "currentColor" : "none"} />
    </button>
  );
}
export { Star_ as WatchStar };

export function TickerLink({ s, className }: { s: string; className?: string }) {
  const { openTicker } = useLive();
  return (
    <button onClick={(e) => { e.stopPropagation(); openTicker(s); }} className={clsx("num font-semibold hover:text-accent", className)}>
      {s}
    </button>
  );
}

// ---------------------------------------------------------------- cards, tabs, chips
export function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={clsx("rounded-2xl border border-line bg-card", className)}>{children}</section>;
}

export function StatCard({ icon, value, label, sub, color = "text-fg", className }: { icon?: React.ReactNode; value: React.ReactNode; label: string; sub?: React.ReactNode; color?: string; className?: string }) {
  return (
    <div className={clsx("flex min-w-0 items-center gap-3 px-4 py-3", className)}>
      {icon && <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-raised">{icon}</div>}
      <div className="min-w-0">
        <div className={clsx("num truncate text-[17px] font-semibold leading-tight", color)}>{value}</div>
        <div className="text-[10px] font-bold uppercase tracking-wide text-fg/90">{label}</div>
        {sub && <div className="truncate text-[10px] text-muted">{sub}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, counts }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void; counts?: Record<string, number> }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {tabs.map((t) => {
        const n = counts?.[t.id];
        return (
          <button
            key={t.id}
            onClick={() => onChange(t.id)}
            className={clsx(
              "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium",
              value === t.id ? "bg-accent/20 text-fg" : n === 0 ? "text-faint hover:text-muted" : "text-muted hover:text-fg"
            )}
          >
            {t.label}
            {n != null && <span className={clsx("num rounded px-1 text-[10px]", value === t.id ? "bg-accent/40 text-white" : "text-faint")}>{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-[160px] items-center justify-center p-6 text-center text-[13px] text-muted">{children}</div>;
}

/** shown when the market-data provider isn't configured or still loading */
/** "10:02" in ET */
const etHm = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

export function DataNotice({ delay = true }: { delay?: boolean }) {
  const { provider, state } = useLive();
  if (provider?.ok && provider.volumeMode !== "real-time") {
    if (!delay) return null;
    // free plan: say exactly how old the full-market numbers are, so they don't look wrong
    const asOf = provider.dataAsOf;
    const marketHours = state === "pre" || state === "open" || state === "after";
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border border-line bg-panel px-4 py-2 text-[11px] text-muted">
        <span className="rounded bg-up/15 px-1.5 font-semibold text-up">Prices: live</span>
        <span className="rounded bg-warn/15 px-1.5 font-semibold text-warn">
          Volume · RVOL · PM/AH levels · charts: {asOf ? `as of ${etHm(asOf)} ET` : "loading…"}
        </span>
        {marketHours && <span>Free data runs about 15–20 min behind, so volume-based numbers and lists can differ from paid real-time scanners.</span>}
      </div>
    );
  }
  if (!provider || provider.ok) return null;
  return (
    <div className="rounded-xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-[12px] text-warn">
      {provider.message || "Market data is starting up…"} {provider.name === "none" && "See README → \"API keys\"."}
    </div>
  );
}

// ---------------------------------------------------------------- Filters popover
export type FilterVals = { minPrice: number; minVol: number; minMcap: number; minRvol: number; minExtVol?: number };

export function filterLabel(f: FilterVals, volLabel = "vol") {
  void volLabel;
  const parts = ["LIQ"];
  if (f.minMcap) parts.push(`> ${big(f.minMcap, 0)}`);
  if (f.minVol) parts.push(`> ${big(f.minVol, 0)}`);
  if (f.minRvol) parts.push(`> ${f.minRvol}x`);
  if (f.minExtVol) parts.push(`> ${big(f.minExtVol, 0)}`);
  return parts.join(" · ");
}

export function FiltersButton({ value, onChange, fields }: {
  value: FilterVals; onChange: (v: FilterVals) => void;
  fields: { key: keyof FilterVals; label: string; options: { v: number; label: string }[] }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-[11px] font-semibold text-accent">
        <SlidersHorizontal size={13} /> Filters · <span className="num">{filterLabel(value)}</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-line bg-panel p-3 shadow-2xl">
            {fields.map((f) => (
              <div key={String(f.key)} className="mb-3">
                <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">{f.label}</div>
                <div className="flex flex-wrap gap-1">
                  {f.options.map((o) => (
                    <button key={o.v} onClick={() => onChange({ ...value, [f.key]: o.v })}
                      className={clsx("rounded-md border px-2 py-1 text-[11px]", value[f.key] === o.v ? "border-accent bg-accent/20 text-fg" : "border-line text-muted hover:text-fg")}>
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <button onClick={() => setOpen(false)} className="w-full rounded-lg bg-accent py-1.5 text-[12px] font-semibold text-white">Done</button>
          </div>
        </>
      )}
    </div>
  );
}

export const FILTER_FIELDS = {
  minPrice: { key: "minPrice" as const, label: "Min price", options: [0, 1, 2, 5, 10].map((v) => ({ v, label: v ? `$${v}` : "Any" })) },
  minVol: { key: "minVol" as const, label: "Min volume", options: [0, 100e3, 500e3, 1e6, 5e6].map((v) => ({ v, label: v ? big(v, 0) : "Any" })) },
  minMcap: { key: "minMcap" as const, label: "Min market cap", options: [0, 300e6, 2e9, 10e9].map((v) => ({ v, label: v ? big(v, 0) : "Any" })) },
  minRvol: { key: "minRvol" as const, label: "Min RVOL", options: [0, 1, 1.5, 2, 3].map((v) => ({ v, label: v ? `${v}×` : "Any" })) },
  minExtVol: { key: "minExtVol" as const, label: "Min extended-hours volume", options: [0, 10e3, 100e3, 500e3].map((v) => ({ v, label: v ? big(v, 0) : "Any" })) },
};

// ---------------------------------------------------------------- the data table
export type Col<R> = {
  id: string;
  group: string;                // NEWS / PRE-MARKET / LEVELS …
  label: string;
  sub?: string;
  sort?: string;                // server sort key
  width?: string;
  align?: "right";
  render: (r: R) => React.ReactNode;
  mobile?: boolean;             // show in the phone card
};

const GROUP_COLOR: Record<string, string> = {
  TICKER: "border-line text-muted", NEWS: "border-info text-info", "PRE-MARKET": "border-warn text-warn", "AFTER-HOURS": "border-warn text-warn",
  LEVELS: "border-down text-down", MOMENTUM: "border-up text-up", THEMES: "border-accent text-accent", VOLUME: "border-muted text-muted",
  CHART: "border-line text-muted", SETUP: "border-accent text-accent", SIGNAL: "border-muted text-muted", CONTEXT: "border-line text-muted",
};

export function ColumnsButton({ cols, hidden, setHidden }: { cols: { id: string; label: string }[]; hidden: string[]; setHidden: (h: string[]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-[11px] font-semibold text-accent">
        <Columns3 size={13} /> Columns <span className="num rounded bg-accent/30 px-1">{cols.length - hidden.length}</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-52 rounded-xl border border-line bg-panel p-2 shadow-2xl">
            {cols.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[12px] hover:bg-raised">
                <input type="checkbox" className="accent-[rgb(var(--accent))]" checked={!hidden.includes(c.id)}
                  onChange={(e) => setHidden(e.target.checked ? hidden.filter((h) => h !== c.id) : [...hidden, c.id])} />
                {c.label}
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** remembers hidden columns per table on this device */
export function useHiddenCols(key: string): [string[], (h: string[]) => void] {
  const [h, setH] = useState<string[]>([]);
  useEffect(() => { try { setH(JSON.parse(localStorage.getItem(`cols:${key}`) || "[]")); } catch {} }, [key]);
  return [h, (v) => { setH(v); localStorage.setItem(`cols:${key}`, JSON.stringify(v)); }];
}

export function DataTable<R extends { s: string; chg?: number | null }>({
  cols, rows, hidden = [], sort, dir, onSort, rowKey, empty, direction, sections,
}: {
  cols: Col<R>[]; rows: R[]; hidden?: string[]; sort?: string; dir?: string; onSort?: (k: string) => void;
  rowKey?: (r: R) => string; empty?: React.ReactNode; direction?: (r: R) => number | null | undefined;
  sections?: { title: React.ReactNode; rows: R[] }[];
}) {
  const { openTicker } = useLive();
  const visible = cols.filter((c) => !hidden.includes(c.id));
  const groups: { name: string; span: number }[] = [];
  for (const c of visible) {
    const last = groups[groups.length - 1];
    if (last && last.name === c.group) last.span++;
    else groups.push({ name: c.group, span: 1 });
  }
  const dirOf = (r: R) => (direction ? direction(r) : r.chg) ?? 0;
  const bodies = sections ?? [{ title: null, rows }];
  const total = bodies.reduce((a, b) => a + b.rows.length, 0);

  return (
    <>
      {/* desktop / tablet: real table */}
      <div className="hidden md:block">
        <table className="w-full border-separate border-spacing-0 text-[12px]">
          <thead className="sticky top-0 z-10 bg-card">
            <tr>
              {groups.map((g, i) => (
                <th key={i} colSpan={g.span} className={clsx("border-b-2 px-3 pb-1 pt-2 text-center text-[10px] font-bold tracking-wider", g.name === "TICKER" || g.name === "" ? "border-line text-transparent" : GROUP_COLOR[g.name] || "border-line text-muted")}>
                  {g.name}
                </th>
              ))}
            </tr>
            <tr>
              {visible.map((c) => (
                <th key={c.id} style={{ width: c.width }} className={clsx("border-b border-line px-3 py-2 text-left align-top font-semibold", c.align === "right" && "text-right")}>
                  <button disabled={!c.sort} onClick={() => c.sort && onSort?.(c.sort)} className={clsx("text-[10px] uppercase tracking-wide", c.sort ? "text-fg hover:text-accent" : "cursor-default text-fg")}>
                    {c.label}
                    {c.sort && sort === c.sort && (dir === "asc" ? <ArrowUp size={10} className="ml-0.5 inline" /> : <ArrowDown size={10} className="ml-0.5 inline" />)}
                  </button>
                  {c.sub && <div className="text-[9px] font-normal normal-case tracking-normal text-faint">{c.sub}</div>}
                </th>
              ))}
            </tr>
          </thead>
          {bodies.map((b, bi) => (
            <tbody key={bi}>
              {b.title && (
                <tr><td colSpan={visible.length} className="border-b border-line bg-bg/40 px-3 py-1.5">{b.title}</td></tr>
              )}
              {b.rows.map((r) => (
                <tr key={rowKey ? rowKey(r) : r.s} onClick={() => openTicker(r.s)} className="cursor-pointer hover:bg-raised/40">
                  {visible.map((c, i) => (
                    <td key={c.id} className={clsx("border-b border-line/60 px-3 py-2.5 align-middle", c.align === "right" && "text-right",
                      i === 0 && (dirOf(r) > 0 ? "border-l-2 border-l-up" : dirOf(r) < 0 ? "border-l-2 border-l-down" : "border-l-2 border-l-transparent"))}>
                      {c.render(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        {total === 0 && (empty ?? <Empty>Nothing matches these filters right now.</Empty>)}
      </div>

      {/* phone: cards */}
      <div className="flex flex-col gap-2 p-2 md:hidden">
        {bodies.map((b, bi) => (
          <div key={bi} className="flex flex-col gap-2">
            {b.title && <div className="px-1 pt-2">{b.title}</div>}
            {b.rows.map((r) => (
              <div key={rowKey ? rowKey(r) : r.s} onClick={() => openTicker(r.s)}
                className={clsx("rounded-xl border border-line bg-bg/40 p-3", dirOf(r) > 0 ? "border-l-2 border-l-up" : dirOf(r) < 0 ? "border-l-2 border-l-down" : "")}>
                <div className="mb-2">{visible[0]?.render(r)}</div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  {visible.filter((c, i) => i > 0 && c.mobile).map((c) => (
                    <div key={c.id} className="min-w-0">
                      <div className="text-[9px] font-bold uppercase tracking-wide text-faint">{c.label}</div>
                      <div className="min-w-0">{c.render(r)}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
        {total === 0 && (empty ?? <Empty>Nothing matches these filters right now.</Empty>)}
      </div>
    </>
  );
}

export function ShowingCount({ showing, scanned, word = "scanned" }: { showing: number; scanned: number; word?: string }) {
  return (
    <div className="text-right leading-tight">
      <div className="text-[11px]"><span className="num font-semibold text-accent">{showing.toLocaleString()}</span> showing</div>
      <div className="num text-[11px] text-muted">{scanned.toLocaleString()} {word}</div>
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder = "Ticker…" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="flex items-center gap-1.5 rounded-lg border border-line bg-bg/40 px-2 py-1.5">
      <input value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} placeholder={placeholder}
        className="num w-20 bg-transparent text-[11px] outline-none placeholder:text-faint" />
      {value && <button onClick={() => onChange("")}><X size={11} className="text-faint" /></button>}
    </label>
  );
}
