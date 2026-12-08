import type { NewsCategory } from "../../lib/types";

// Keyword rules, checked in order — the first match wins. Edit to taste.
const RULES: [NewsCategory, RegExp][] = [
  ["Legal", /\b(class action|shareholder alert|investor alert|securities fraud|lawsuit|law offices?|investigat(?:ion|es|ing) (?:on behalf|potential)|rosen law|pomerantz|bragar|levi & korsinsky|kessler topaz|glancy|robbins geller|lead plaintiff|deadline alert|halper sadeh|monteverde)\b/i],
  ["FDA", /\b(fda|pdufa|clinical (?:trial|hold)|phase (?:1|2|3|i{1,3})\b|breakthrough therapy|orphan drug|510\(k\)|biologics license|\bnda\b|\bbla\b|topline (?:data|results))/i],
  ["M&A", /\b(acquire[sd]?|acquisition|merger|to be acquired|buyout|takeover|tender offer|definitive agreement to (?:acquire|combine|merge)|go(?:ing)?[- ]private)\b/i],
  ["Offering", /\b(public offering|private placement|registered direct|at[- ]the[- ]market|atm program|priced? (?:its|an?) offering|convertible (?:senior )?notes? offering|pricing of|shelf registration|warrants? (?:inducement|exercise))\b/i],
  ["Earnings", /\b(earnings|quarterly results|(?:first|second|third|fourth)[- ]quarter(?: fiscal)?(?: \d{4})? (?:financial )?results|q[1-4] (?:\d{4} )?results|revenue (?:of|rose|fell|grew)|eps|guidance|fiscal (?:year )?\d{4} (?:financial )?results|reports? (?:record )?results)\b/i],
  ["Analyst", /\b(upgrade[sd]?|downgrade[sd]?|price target|initiates? coverage|reiterates?|outperform|underperform|overweight|underweight|buy rating|sell rating|analyst)\b/i],
  ["Dividend", /\b(dividend|distribution|special cash|share (?:buyback|repurchase)|stock split)\b/i],
  ["Deal", /\b(contract|agreement|partnership|collaborat(?:ion|es)|award(?:ed)?|memorandum of understanding|\bmou\b|supply deal|licens(?:e|ing) (?:deal|agreement)|signs?)\b/i],
  ["Product", /\b(launch(?:es|ed)?|unveil[s]?|introduc(?:es|ed)|release[sd]?|new (?:product|platform|model)|rolls? out|debut[s]?|available now)\b/i],
  ["Corporate", /\b(appoint(?:s|ed|ment)|ceo|cfo|board of directors|names? .* (?:chief|president)|resign(?:s|ed|ation)|annual meeting|conference call|to present at|investor day|rebrand|headquarters|nasdaq (?:notice|deficiency)|reverse (?:stock )?split)\b/i],
];

export function classify(headline: string, summary = ""): NewsCategory {
  const text = `${headline} ${summary.slice(0, 300)}`;
  for (const [cat, re] of RULES) if (re.test(text)) return cat;
  return "News";
}

/** Benzinga "Why Is It Moving"-style headlines. */
export function isWiim(headline: string): boolean {
  return /\b(why (?:is|are) .{1,60} (?:stock|shares)|shares? (?:are|is) (?:trading|moving|falling|rising|sliding|soaring|jumping|plunging)|stock (?:is )?(?:moving|soaring|sinking|plunging|jumping) (?:higher|lower)?|what'?s going on with)\b/i.test(headline);
}

/** "(NASDAQ: RSSS)", "NYSE:ABC", "(NYSE American: XYZ)" → tickers */
export function extractTickers(text: string): string[] {
  const out = new Set<string>();
  const re = /\b(?:NASDAQ|Nasdaq|NYSE(?: American| Arca)?|NYSEAMERICAN|AMEX|Cboe|CBOE)\s*(?:[A-Za-z ]{0,20})?:\s*([A-Z]{1,5}(?:\.[A-Z])?)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.add(m[1].replace(".", "-"));
  return [...out];
}

/** normalised headline used to drop the same story from two sources */
export function dedupeKey(headline: string): string {
  return headline.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 90);
}

export type Reaction = "NO MOVE YET" | "LOW" | "HIGH";
export function reactionLabel(movePct: number | null, low: number, high: number): Reaction | null {
  if (movePct == null) return null;
  const a = Math.abs(movePct);
  if (a < low) return "NO MOVE YET";
  if (a > high) return "HIGH";
  return "LOW";
}

/** Bullish / Bearish / Chop from the ticker's move today (±1%). */
export function sentiment(chg: number | null): "Bullish" | "Bearish" | "Chop" {
  if (chg == null || Math.abs(chg) < 1) return "Chop";
  return chg > 0 ? "Bullish" : "Bearish";
}

export function newsSession(ts: number, etMin: number): "pre" | "regular" | "after" | "overnight" {
  void ts;
  if (etMin >= 240 && etMin < 570) return "pre";
  if (etMin >= 570 && etMin < 960) return "regular";
  if (etMin >= 960 && etMin < 1200) return "after";
  return "overnight";
}
