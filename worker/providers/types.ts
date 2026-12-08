import type { Bar } from "../../lib/types";

export type Asset = { symbol: string; name: string; exchange: string; isEtf: boolean };
export type Snapshot = {
  price: number | null; priceTs: number | null;   // last trade
  day: Bar | null;                                // today's (or the latest session's) daily bar
  prevDay: Bar | null;
};
export type Session = { date: string; open: string; close: string }; // "2026-12-07", "09:30", "16:00"
export type RawNews = {
  id: string; ts: number; headline: string; summary: string; source: string; author: string; url: string; symbols: string[];
};
export type Timeframe = "1Min" | "5Min" | "15Min" | "30Min" | "1Day";
export type TradeTick = { s: string; p: number; t: number };

/**
 * One interface for every market-data provider. Switch with DATA_PROVIDER in .env.local.
 * A provider that can't do something leaves the method out (see `capabilities`).
 */
export interface MarketDataProvider {
  name: string;
  /** true = live prices from every exchange; false = partial live (e.g. one exchange) or delayed */
  realtimeFullMarket: boolean;
  capabilities: { fullMarket: boolean; delayedFullMarket: boolean; news: boolean; calendar: boolean };
  listAssets(): Promise<Asset[]>;
  /** latest trade price for each symbol (as live as the plan allows) */
  getQuotes(symbols: string[]): Promise<Map<string, { price: number; ts: number }>>;
  /** price + daily bars. mode "delayed" = full-market data that may be 15 min behind */
  getSnapshot(symbols: string[], mode: "live" | "delayed"): Promise<Map<string, Snapshot>>;
  /** full-market bars; on free plans `end` is automatically kept 15+ minutes in the past */
  getBars(symbols: string[], tf: Timeframe, start: Date, end?: Date, onPage?: (bars: Map<string, Bar[]>) => void): Promise<Map<string, Bar[]>>;
  /** the most recent bars of one symbol, as live as possible (for the chart drawer) */
  getRecentBars(symbol: string, tf: Timeframe, start: Date): Promise<Bar[]>;
  streamTrades?(symbols: string[], onTick: (t: TradeTick) => void): { setSymbols(s: string[]): void; close(): void };
  getCalendar?(start: string, end: string): Promise<Session[]>;
  getNews?(since: number, maxPages?: number): Promise<RawNews[]>;
}

export class NotSupported extends Error {}
