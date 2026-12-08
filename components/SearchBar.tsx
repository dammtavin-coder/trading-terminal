"use client";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useLive } from "@/lib/live";
import { price, pct, tone } from "@/lib/format";

type Hit = { s: string; name: string; price: number | null; chg: number | null };

export function SearchBar() {
  const { openTicker } = useLive();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState(0);
  const [isMac, setIsMac] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current?.focus(); ref.current?.select(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    const t = setTimeout(() => fetch(`/api/search?q=${encodeURIComponent(q)}`).then((r) => r.json()).then((h) => { setHits(h); setSel(0); }).catch(() => {}), 120);
    return () => clearTimeout(t);
  }, [q]);

  const choose = (s: string) => { openTicker(s); setQ(""); setHits([]); ref.current?.blur(); };

  return (
    <div className="relative">
      <label className="flex items-center gap-2 rounded-lg border border-line bg-bg/40 px-3 py-1.5 xl:w-[400px]">
        <Search size={14} className="text-faint" />
        <input
          ref={ref} value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.min(x + 1, hits.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(x - 1, 0)); }
            if (e.key === "Enter") { const h = hits[sel]; if (h) choose(h.s); else if (/^[A-Za-z]{1,5}$/.test(q.trim())) choose(q.trim().toUpperCase()); }
            if (e.key === "Escape") { setQ(""); ref.current?.blur(); }
          }}
          placeholder="Search ticker or company…"
          className="w-full min-w-0 bg-transparent text-[12px] outline-none placeholder:text-faint"
        />
        <kbd className="whitespace-nowrap rounded border border-line px-1.5 py-0.5 text-2xs text-faint">{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </label>
      {hits.length > 0 && (
        <div className="absolute left-0 right-0 z-40 mt-1 overflow-hidden rounded-xl border border-line bg-panel shadow-2xl">
          {hits.map((h, i) => (
            <button key={h.s} onMouseDown={(e) => { e.preventDefault(); choose(h.s); }} onMouseEnter={() => setSel(i)}
              className={`flex w-full items-center gap-3 px-3 py-2 text-left text-[12px] ${i === sel ? "bg-raised" : ""}`}>
              <span className="num w-14 font-semibold">{h.s}</span>
              <span className="min-w-0 flex-1 truncate text-muted">{h.name}</span>
              <span className="num">{price(h.price)}</span>
              <span className={`num w-16 text-right ${tone(h.chg)}`}>{pct(h.chg)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
