// Manual live check of the free, key-less sources:  npx tsx worker/providers/live-check.test-manual.ts
process.env.SEC_USER_AGENT ||= "TavinTerminal live-check admin@example.com";
import { latestForm4, fetchForm4 } from "./sec";
import { fetchRss, RSS_FEEDS } from "./rss";
import { spdrHoldings } from "./holdings";

async function main() {
  const list = await latestForm4(0, 40);
  console.log("Form 4 entries:", list.length);
  for (const f of list.slice(0, 6)) {
    const r = await fetchForm4(f.acc, f.url, f.filedAt);
    console.log(
      r
        ? `  ${r.ticker} ${r.type} ${r.shares}sh @${r.avgPrice?.toFixed(2)} $${Math.round(r.value)} fills=${r.fills} holds=${r.holdsAfter} (${r.holdsChangePct?.toFixed(1)}%) ${r.insider} · ${r.role}`
        : "  (no ticker — skipped)"
    );
  }
  const news = await fetchRss(RSS_FEEDS[0]);
  console.log("PR Newswire stories:", news.length, "with tickers:", news.filter((n) => n.symbols.length).length);
  for (const n of news.filter((n) => n.symbols.length).slice(0, 3)) console.log("  ", n.symbols, n.headline.slice(0, 70));
  const h = await spdrHoldings("XLE");
  console.log("XLE holdings:", h.length, h.slice(0, 8));
}
main();
