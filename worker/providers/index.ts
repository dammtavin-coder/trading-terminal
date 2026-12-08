import type { MarketDataProvider } from "./types";
import { AlpacaProvider } from "./alpaca";
import { FinnhubClient, FinnhubProvider } from "./finnhub";
import { PolygonProvider } from "./polygon";

export function makeFinnhub(): FinnhubClient | null {
  return process.env.FINNHUB_API_KEY ? new FinnhubClient(process.env.FINNHUB_API_KEY) : null;
}

/** Picks the market-data provider from DATA_PROVIDER (alpaca | polygon | finnhub). */
export function makeProvider(finnhub: FinnhubClient | null): { provider: MarketDataProvider | null; problem: string | null } {
  const which = (process.env.DATA_PROVIDER || "alpaca").toLowerCase();
  if (which === "alpaca") {
    const k = process.env.ALPACA_KEY_ID, s = process.env.ALPACA_SECRET_KEY;
    if (!k || !s) return { provider: null, problem: "Add ALPACA_KEY_ID and ALPACA_SECRET_KEY to turn on market data." };
    return { provider: new AlpacaProvider(k, s), problem: null };
  }
  if (which === "polygon") {
    if (!process.env.POLYGON_API_KEY) return { provider: null, problem: "Add POLYGON_API_KEY." };
    return { provider: new PolygonProvider(process.env.POLYGON_API_KEY), problem: null };
  }
  if (which === "finnhub") {
    if (!finnhub) return { provider: null, problem: "Add FINNHUB_API_KEY." };
    return { provider: new FinnhubProvider(finnhub), problem: "Finnhub's free plan can't scan the whole market — scanner pages stay empty." };
  }
  return { provider: null, problem: `Unknown DATA_PROVIDER "${which}". Use alpaca, polygon or finnhub.` };
}
