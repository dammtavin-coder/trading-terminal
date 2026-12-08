// Polygon.io (now "Massive") adapter — only useful with a paid key; the free plan is end-of-day only.
// Not tested against a live account. Docs: https://polygon.io/docs/stocks
import type { Bar } from "../../lib/types";
import { fetchJson, RateLimiter, chunk } from "../util";
import type { Asset, MarketDataProvider, Snapshot, Timeframe } from "./types";

const API = "https://api.polygon.io";
const TF: Record<Timeframe, [number, string]> = { "1Min": [1, "minute"], "5Min": [5, "minute"], "15Min": [15, "minute"], "30Min": [30, "minute"], "1Day": [1, "day"] };

export class PolygonProvider implements MarketDataProvider {
  name = "Polygon";
  realtimeFullMarket = (process.env.POLYGON_REALTIME || "false") === "true";
  capabilities = { fullMarket: true, delayedFullMarket: true, news: false, calendar: false };
  private limiter = new RateLimiter(Number(process.env.POLYGON_RPM || 300), 60_000);
  constructor(private key: string) {}
  private get<T>(url: string) {
    return fetchJson<T>(`${url}${url.includes("?") ? "&" : "?"}apiKey=${this.key}`, {}, { limiter: this.limiter });
  }
  async listAssets(): Promise<Asset[]> {
    const out: Asset[] = [];
    let url: string | null = `${API}/v3/reference/tickers?market=stocks&active=true&limit=1000`;
    while (url) {
      const res: any = await this.get(url);
      for (const t of res.results || [])
        if ((t.type === "CS" || t.type === "ETF") && /^[A-Z]{1,5}$/.test(t.ticker))
          out.push({ symbol: t.ticker, name: t.name, exchange: t.primary_exchange, isEtf: t.type === "ETF" });
      url = res.next_url || null;
    }
    return out;
  }
  async getQuotes(symbols: string[]) {
    const snaps = await this.getSnapshot(symbols);
    const out = new Map<string, { price: number; ts: number }>();
    for (const [s, v] of snaps) if (v.price != null) out.set(s, { price: v.price, ts: v.priceTs ?? Date.now() });
    return out;
  }
  async getSnapshot(symbols: string[]): Promise<Map<string, Snapshot>> {
    const out = new Map<string, Snapshot>();
    for (const part of chunk(symbols, 250)) {
      const res: any = await this.get(`${API}/v2/snapshot/locale/us/markets/stocks/tickers?tickers=${part.join(",")}`);
      for (const t of res.tickers || []) {
        const d = t.day, p = t.prevDay;
        out.set(t.ticker, {
          price: t.lastTrade?.p ?? t.min?.c ?? null,
          priceTs: t.lastTrade?.t ? Math.floor(t.lastTrade.t / 1e6) : t.updated ? Math.floor(t.updated / 1e6) : null,
          day: d ? { t: Date.now(), o: d.o, h: d.h, l: d.l, c: d.c, v: d.v } : null,
          prevDay: p ? { t: 0, o: p.o, h: p.h, l: p.l, c: p.c, v: p.v } : null,
        });
      }
    }
    return out;
  }
  async getBars(symbols: string[], tf: Timeframe, start: Date, end = new Date()) {
    const [mult, span] = TF[tf];
    const out = new Map<string, Bar[]>();
    for (const s of symbols) {
      const res: any = await this.get(`${API}/v2/aggs/ticker/${s}/range/${mult}/${span}/${start.getTime()}/${end.getTime()}?adjusted=true&sort=asc&limit=50000`);
      out.set(s, (res.results || []).map((b: any) => ({ t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })));
    }
    return out;
  }
  async getRecentBars(symbol: string, tf: Timeframe, start: Date) {
    return (await this.getBars([symbol], tf, start)).get(symbol) || [];
  }
}
