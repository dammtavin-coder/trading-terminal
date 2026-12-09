// Shapes shared by the server (worker) and the browser.

export type Bar = { t: number; o: number; h: number; l: number; c: number; v: number };

export type EmaStatus = { label: "Above" | "Below" | "Testing"; pct: number } | null;

export type Tag =
  | "Above PDH" | "Below PDL" | "Above PMH" | "Below PML"
  | "Inside Day" | "Outside Day" | "Large Gap" | "News" | "Day 2" | "Day 3+";

export type NewsLite = {
  id: string; ts: number; headline: string; source: string; category: NewsCategory; wiim: boolean;
  summary: string;           // short summary (shown for "why it's moving" stories)
};

export type Row = {
  s: string;
  name: string;
  isEtf: boolean;
  /** freshest price we have and where it came from */
  price: number | null;
  priceSrc: "live" | "delayed" | null;
  prevClose: number | null;
  chg: number | null;        // % vs previous close
  chg5d: number | null;      // % vs close 5 sessions ago
  gap: number | null;        // % open vs previous close
  open: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  vol: number | null;        // today's full-market volume (15 min behind on the free plan)
  adv: number | null;        // 30-day average daily volume
  pctAdv: number | null;
  rvol: number | null;       // time-of-day adjusted relative volume
  pdh: number | null; pdl: number | null;
  pmh: number | null; pml: number | null; pmVol: number | null; pmPct: number | null;
  ahHigh: number | null; ahLow: number | null; ahPct: number | null; ahVol: number | null; regClose: number | null;
  orHigh: number | null; orDist: number | null; // % distance of price from opening-range high
  ema8: number | null; ema: EmaStatus;
  mcap: number | null;       // dollars
  sector: string | null;     // SPDR sector ETF symbol (XLK …)
  themes: string[];          // theme ETFs this stock belongs to
  tags: Tag[];
  spark: number[];           // intraday closes (30-min bars)
  news: NewsLite | null;     // latest story for this ticker today
  newsCount: number;
  day2: { side: "long" | "short"; stage: string; status: string; day: number; triggerDate: string; sinceTrigger: number | null } | null;
};

export type MarketState = "pre" | "open" | "after" | "closed";

export type IndexQuote = { s: string; price: number | null; chg: number | null };

export type ProviderInfo = {
  name: string;
  priceMode: "real-time" | "delayed";
  volumeMode: "real-time" | "delayed 15m";
  dataAsOf?: number | null;    // full-market volume/levels are complete up to this time (ms)
  ok: boolean;
  message: string;
};

export type NewsCategory =
  | "Legal" | "M&A" | "Earnings" | "Analyst" | "Offering" | "Product" | "Dividend" | "Corporate" | "FDA" | "Deal" | "News";

export type NewsItem = {
  id: string;
  ts: number;               // publish time (ms)
  headline: string;
  summary: string;
  source: string;
  author: string;
  url: string;
  symbols: string[];
  category: NewsCategory;
  wiim: boolean;
  /** price of the first symbol when we saw the story (or the bar at publish time) */
  basePrice: number | null;
};

export type Filing = {
  acc: string;
  filedAt: number;
  ticker: string;
  issuer: string;
  insider: string;
  role: string;
  roleGroup: "Director" | "Officer" | "10% owner" | "Other";
  code: string;             // SEC transaction code of the main transaction (P, S, A, M, F, G …)
  type: "BUY" | "SELL" | "GRANT" | "EXERCISE" | "TAX" | "GIFT" | "OTHER";
  ad: "A" | "D";            // acquired or disposed (net)
  shares: number;           // net shares (+ acquired, − disposed)
  avgPrice: number | null;
  value: number;            // $ value of priced shares
  fills: number;
  holdsAfter: number | null;
  holdsChangePct: number | null;
  tradeFrom: string;
  tradeTo: string;
  url: string;
};

export type Pick = {
  id: number; userId: number; symbol: string; trend: "Bullish" | "Bearish"; setup: string; notes: string;
  confidence: "high" | "normal"; createdAt: number; updatedAt: number;
};
export type PriceAlert = {
  id: number; userId: number; symbol: string; direction: "above" | "below"; price: number; createdAt: number; triggeredAt: number | null;
};
export type User = { id: number; email: string; name: string };
export type ChatMessage = {
  id: number; channel: string; author: string; body: string; isAlert: boolean; createdAt: number;
};

/** messages pushed over the WebSocket */
export type ServerPush =
  | { type: "hello"; provider: ProviderInfo; state: MarketState; versions: Record<string, number>; indices: IndexQuote[] }
  | { type: "indices"; indices: IndexQuote[] }
  | { type: "state"; state: MarketState; provider: ProviderInfo }
  | { type: "version"; key: string; v: number }
  | { type: "toast"; kind: "catalyst" | "alert" | "chat"; title: string; body: string; symbol?: string; ts: number; userId?: number }
  | { type: "chat"; message: ChatMessage };
