// SEC EDGAR Form 4 (insider trades). Free, no key.
// SEC rules: identify yourself with a User-Agent that includes an email, and stay under 10 requests/second.
// https://www.sec.gov/os/accessing-edgar-data
import { XMLParser } from "fast-xml-parser";
import type { Filing } from "../../lib/types";
import { fetchRetry, RateLimiter } from "../util";

const limiter = new RateLimiter(4, 1000); // 4 req/s — well under SEC's 10
const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: false });
const ua = () => process.env.SEC_USER_AGENT || "";

const get = async (url: string) =>
  (await fetchRetry(url, { headers: { "User-Agent": ua(), "Accept-Encoding": "gzip, deflate" } }, { limiter })).text();
const arr = <T,>(x: T | T[] | undefined): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const val = (x: any): string => (x == null ? "" : typeof x === "object" ? String(x.value ?? x["#text"] ?? "") : String(x));
const num = (x: any): number | null => {
  const n = parseFloat(val(x));
  return isFinite(n) ? n : null;
};

export function secReady() {
  return ua().includes("@");
}

/** Latest Form 4 filings: accession number, filing index URL, filed time. */
export async function latestForm4(start = 0, count = 100): Promise<{ acc: string; url: string; filedAt: number }[]> {
  const xml = await get(
    `https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=4&company=&dateb=&owner=include&start=${start}&count=${count}&output=atom`
  );
  const feed = parser.parse(xml).feed;
  const seen = new Set<string>();
  const out: { acc: string; url: string; filedAt: number }[] = [];
  for (const e of arr<any>(feed?.entry)) {
    const term = e.category?.["@_term"];
    if (term !== "4" && term !== "4/A") continue;
    const acc = String(e.id || "").split("accession-number=")[1];
    if (!acc || seen.has(acc)) continue;
    seen.add(acc);
    out.push({ acc, url: e.link?.["@_href"], filedAt: Date.parse(e.updated) });
  }
  return out;
}

const TYPE: Record<string, Filing["type"]> = {
  P: "BUY", S: "SELL", A: "GRANT", M: "EXERCISE", X: "EXERCISE", C: "EXERCISE", F: "TAX", G: "GIFT",
};
// which transaction "names" a filing that contains several kinds
const PRIORITY = ["P", "M", "X", "C", "A", "S", "F", "G"];

export type ParsedFiling = Filing & { pValue: number; sValue: number; hasP: boolean; hasS: boolean };

/** Downloads and summarises one Form 4. Returns null for filings without a tradable ticker. */
export async function fetchForm4(acc: string, indexUrl: string, filedAt: number): Promise<ParsedFiling | null> {
  const dir = indexUrl.replace(/\/[^/]+$/, "");
  const idx = JSON.parse(await get(`${dir}/index.json`));
  const xmlName = arr<any>(idx?.directory?.item)
    .map((i) => String(i.name))
    .find((n) => n.endsWith(".xml"));
  if (!xmlName) return null;
  const doc = parser.parse(await get(`${dir}/${xmlName}`)).ownershipDocument;
  if (!doc) return null;
  const ticker = val(doc.issuer?.issuerTradingSymbol).trim().toUpperCase();
  if (!/^[A-Z]{1,5}$/.test(ticker)) return null;

  const owner = arr<any>(doc.reportingOwner)[0] || {};
  const rel = owner.reportingOwnerRelationship || {};
  const yes = (x: any) => /^(1|true)$/i.test(val(x));
  const role =
    [
      yes(rel.isDirector) && "Director",
      yes(rel.isOfficer) && (val(rel.officerTitle) || "Officer"),
      yes(rel.isTenPercentOwner) && "10% owner",
      yes(rel.isOther) && (val(rel.otherText) || "Other"),
    ]
      .filter(Boolean)
      .join(", ") || "Insider";
  const roleGroup: Filing["roleGroup"] = yes(rel.isOfficer)
    ? "Officer"
    : yes(rel.isDirector)
      ? "Director"
      : yes(rel.isTenPercentOwner)
        ? "10% owner"
        : "Other";

  type Tx = { code: string; shares: number; price: number | null; ad: "A" | "D"; date: string; after: number | null };
  const read = (t: any): Tx => ({
    code: val(t.transactionCoding?.transactionCode),
    shares: num(t.transactionAmounts?.transactionShares) ?? 0,
    price: num(t.transactionAmounts?.transactionPricePerShare),
    ad: val(t.transactionAmounts?.transactionAcquiredDisposedCode) === "D" ? "D" : "A",
    date: val(t.transactionDate),
    after: num(t.postTransactionAmounts?.sharesOwnedFollowingTransaction),
  });
  const txs: Tx[] = arr<any>(doc.nonDerivativeTable?.nonDerivativeTransaction).map(read);
  const derivOnly = txs.length === 0;
  if (derivOnly) txs.push(...arr<any>(doc.derivativeTable?.derivativeTransaction).map(read));
  if (!txs.length) return null;

  const code = PRIORITY.find((c) => txs.some((t) => t.code === c)) || txs[0].code;
  const main = txs.filter((t) => t.code === code);
  const signed = main.reduce((a, t) => a + (t.ad === "A" ? t.shares : -t.shares), 0);
  const priced = main.filter((t) => t.price != null && t.price > 0);
  const pricedShares = priced.reduce((a, t) => a + t.shares, 0);
  const value = priced.reduce((a, t) => a + t.shares * (t.price as number), 0);
  const holdsAfter = derivOnly ? null : ([...txs].reverse().find((t) => t.after != null)?.after ?? null);
  const netAll = txs.reduce((a, t) => a + (t.ad === "A" ? t.shares : -t.shares), 0);
  const before = holdsAfter != null ? holdsAfter - netAll : null;
  const dates = txs.map((t) => t.date).filter(Boolean).sort();
  const dollars = (c: string) => txs.filter((t) => t.code === c && t.price).reduce((a, t) => a + t.shares * (t.price as number), 0);

  return {
    acc,
    filedAt,
    ticker,
    issuer: val(doc.issuer?.issuerName),
    insider: val(owner.reportingOwnerId?.rptOwnerName),
    role,
    roleGroup,
    code,
    type: TYPE[code] || "OTHER",
    ad: signed >= 0 ? "A" : "D",
    shares: signed,
    avgPrice: pricedShares ? value / pricedShares : null,
    value,
    fills: main.length,
    holdsAfter,
    holdsChangePct: before != null && before > 0 && holdsAfter != null ? ((holdsAfter - before) / before) * 100 : null,
    tradeFrom: dates[0] || "",
    tradeTo: dates[dates.length - 1] || "",
    url: indexUrl,
    pValue: dollars("P"),
    sValue: dollars("S"),
    hasP: txs.some((t) => t.code === "P"),
    hasS: txs.some((t) => t.code === "S"),
  };
}

/**
 * Shares outstanding for every US-listed company that files with the SEC, in a handful of requests:
 * the XBRL "frames" API gives every company's dei:EntityCommonStockSharesOutstanding for a quarter,
 * and company_tickers.json maps the SEC's company number (CIK) to a ticker.
 * Market cap = shares outstanding × price. Foreign companies that don't file this field are left out
 * (their market cap stays unknown rather than guessed).
 */
export async function sharesOutstanding(): Promise<Map<string, number>> {
  const tickers = JSON.parse(await get("https://www.sec.gov/files/company_tickers.json")) as Record<string, { cik_str: number; ticker: string }>;
  const byCik = new Map<number, { val: number; end: string }>();
  // the last six calendar quarters, newest first; keep each company's most recent figure
  const now = new Date();
  let y = now.getUTCFullYear(), q = Math.floor(now.getUTCMonth() / 3) + 1;
  for (let i = 0; i < 6; i++) {
    try {
      const frame = JSON.parse(await get(`https://data.sec.gov/api/xbrl/frames/dei/EntityCommonStockSharesOutstanding/shares/CY${y}Q${q}I.json`));
      for (const r of frame.data as { cik: number; val: number; end: string }[]) {
        const cur = byCik.get(r.cik);
        if (r.val > 0 && (!cur || r.end > cur.end)) byCik.set(r.cik, { val: r.val, end: r.end });
      }
    } catch { /* that quarter isn't published yet */ }
    if (--q === 0) { q = 4; y--; }
  }
  const out = new Map<string, number>();
  for (const t of Object.values(tickers)) {
    const v = byCik.get(t.cik_str);
    if (v) out.set(t.ticker.replace("-", ".").toUpperCase(), v.val);
  }
  return out;
}
