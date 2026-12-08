// Storage: SQLite through libSQL + Drizzle.
//   On your PC:  a file (data/local.db) — nothing to set up.
//   On Render:   Turso (free hosted SQLite) via TURSO_DATABASE_URL + TURSO_AUTH_TOKEN, because Render's
//                free plan wipes its disk whenever the app restarts.
// To move to Postgres later, swap the client and the sqlite-core imports for pg-core.
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { desc, eq, gte } from "drizzle-orm";
import fs from "node:fs";
import type { ChatMessage, Filing, NewsItem, Pick, PriceAlert } from "../lib/types";

export const kv = sqliteTable("kv", { key: text("key").primaryKey(), value: text("value").notNull() });
export const watchlist = sqliteTable("watchlist", { symbol: text("symbol").primaryKey(), addedAt: integer("added_at").notNull() });
export const picks = sqliteTable("picks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  symbol: text("symbol").notNull(), trend: text("trend").notNull(), setup: text("setup").notNull(),
  notes: text("notes").notNull(), confidence: text("confidence").notNull(),
  createdAt: integer("created_at").notNull(), updatedAt: integer("updated_at").notNull(),
});
export const alerts = sqliteTable("alerts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  symbol: text("symbol").notNull(), direction: text("direction").notNull(), price: real("price").notNull(),
  createdAt: integer("created_at").notNull(), triggeredAt: integer("triggered_at"),
});
export const chat = sqliteTable("chat", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  channel: text("channel").notNull(), author: text("author").notNull(), body: text("body").notNull(),
  isAlert: integer("is_alert").notNull(), createdAt: integer("created_at").notNull(),
});
export const news = sqliteTable("news", { id: text("id").primaryKey(), ts: integer("ts").notNull(), data: text("data").notNull() });
export const filings = sqliteTable("filings", { acc: text("acc").primaryKey(), filedAt: integer("filed_at").notNull(), data: text("data").notNull() });
export const profiles = sqliteTable("profiles", {
  symbol: text("symbol").primaryKey(), mcap: real("mcap"), industry: text("industry"), updatedAt: integer("updated_at").notNull(),
});

const DDL = [
  `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS watchlist (symbol TEXT PRIMARY KEY, added_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS picks (id INTEGER PRIMARY KEY AUTOINCREMENT, symbol TEXT NOT NULL, trend TEXT NOT NULL, setup TEXT NOT NULL, notes TEXT NOT NULL, confidence TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, symbol TEXT NOT NULL, direction TEXT NOT NULL, price REAL NOT NULL, created_at INTEGER NOT NULL, triggered_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, is_alert INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS news (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, data TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS news_ts ON news(ts)`,
  `CREATE TABLE IF NOT EXISTS filings (acc TEXT PRIMARY KEY, filed_at INTEGER NOT NULL, data TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS filings_ts ON filings(filed_at)`,
  `CREATE TABLE IF NOT EXISTS profiles (symbol TEXT PRIMARY KEY, mcap REAL, industry TEXT, updated_at INTEGER NOT NULL)`,
];

export class Store {
  private client: Client;
  db;
  persistent: boolean;

  constructor() {
    const url = process.env.TURSO_DATABASE_URL;
    if (url) {
      this.client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
      this.persistent = true;
    } else {
      fs.mkdirSync("data", { recursive: true });
      this.client = createClient({ url: "file:data/local.db" });
      // a local file only survives restarts on your own PC, not on Render's free plan
      this.persistent = !process.env.RENDER;
    }
    this.db = drizzle(this.client);
  }

  async init() {
    for (const s of DDL) await this.client.execute(s);
  }

  // ---- key/value settings
  async getKv(key: string): Promise<string | null> {
    const r = await this.db.select().from(kv).where(eq(kv.key, key));
    return r[0]?.value ?? null;
  }
  async setKv(key: string, value: string) {
    await this.db.insert(kv).values({ key, value }).onConflictDoUpdate({ target: kv.key, set: { value } });
  }

  // ---- watchlist
  async watchlist(): Promise<string[]> {
    return (await this.db.select().from(watchlist).orderBy(watchlist.addedAt)).map((r) => r.symbol);
  }
  async addWatch(symbol: string) {
    await this.db.insert(watchlist).values({ symbol, addedAt: Date.now() }).onConflictDoNothing();
  }
  async removeWatch(symbol: string) {
    await this.db.delete(watchlist).where(eq(watchlist.symbol, symbol));
  }

  // ---- picks
  async picks(): Promise<Pick[]> {
    return (await this.db.select().from(picks).orderBy(desc(picks.updatedAt))) as Pick[];
  }
  async savePick(p: Omit<Pick, "id" | "createdAt" | "updatedAt"> & { id?: number }) {
    const now = Date.now();
    if (p.id) {
      await this.db.update(picks).set({ symbol: p.symbol, trend: p.trend, setup: p.setup, notes: p.notes, confidence: p.confidence, updatedAt: now }).where(eq(picks.id, p.id));
    } else {
      await this.db.insert(picks).values({ symbol: p.symbol, trend: p.trend, setup: p.setup, notes: p.notes, confidence: p.confidence, createdAt: now, updatedAt: now });
    }
  }
  async deletePick(id: number) {
    await this.db.delete(picks).where(eq(picks.id, id));
  }

  // ---- price alerts
  async alerts(): Promise<PriceAlert[]> {
    return (await this.db.select().from(alerts).orderBy(desc(alerts.createdAt))) as PriceAlert[];
  }
  async addAlert(symbol: string, direction: "above" | "below", price: number) {
    await this.db.insert(alerts).values({ symbol, direction, price, createdAt: Date.now(), triggeredAt: null });
  }
  async triggerAlert(id: number) {
    await this.db.update(alerts).set({ triggeredAt: Date.now() }).where(eq(alerts.id, id));
  }
  async deleteAlert(id: number) {
    await this.db.delete(alerts).where(eq(alerts.id, id));
  }

  // ---- community chat
  async chat(channel: string, limit = 200): Promise<ChatMessage[]> {
    const rows = await this.db.select().from(chat).where(eq(chat.channel, channel)).orderBy(desc(chat.id)).limit(limit);
    return rows.reverse().map((r) => ({ ...r, isAlert: !!r.isAlert }));
  }
  async addChat(channel: string, author: string, body: string, isAlert: boolean): Promise<ChatMessage> {
    const createdAt = Date.now();
    const r = await this.db.insert(chat).values({ channel, author, body, isAlert: isAlert ? 1 : 0, createdAt }).returning();
    return { ...r[0], isAlert };
  }

  // ---- news & filings cache (so a restart doesn't lose today's feed or reaction baselines)
  async recentNews(since: number): Promise<NewsItem[]> {
    return (await this.db.select().from(news).where(gte(news.ts, since))).map((r) => JSON.parse(r.data));
  }
  async saveNews(items: NewsItem[]) {
    for (const n of items) await this.db.insert(news).values({ id: n.id, ts: n.ts, data: JSON.stringify(n) }).onConflictDoNothing();
  }
  async pruneNews(before: number) {
    await this.client.execute({ sql: "DELETE FROM news WHERE ts < ?", args: [before] });
  }
  async recentFilings(since: number): Promise<Filing[]> {
    return (await this.db.select().from(filings).where(gte(filings.filedAt, since))).map((r) => JSON.parse(r.data));
  }
  async saveFiling(f: Filing) {
    await this.db.insert(filings).values({ acc: f.acc, filedAt: f.filedAt, data: JSON.stringify(f) }).onConflictDoNothing();
  }
  async hasFiling(acc: string) {
    return (await this.db.select({ a: filings.acc }).from(filings).where(eq(filings.acc, acc))).length > 0;
  }
  async pruneFilings(before: number) {
    await this.client.execute({ sql: "DELETE FROM filings WHERE filed_at < ?", args: [before] });
  }

  // ---- company profiles (market cap)
  async profiles(): Promise<Map<string, { mcap: number | null; industry: string | null; updatedAt: number }>> {
    const m = new Map();
    for (const r of await this.db.select().from(profiles)) m.set(r.symbol, r);
    return m;
  }
  async saveProfile(symbol: string, mcap: number | null, industry: string | null) {
    const v = { symbol, mcap, industry, updatedAt: Date.now() };
    await this.db.insert(profiles).values(v).onConflictDoUpdate({ target: profiles.symbol, set: v });
  }
}

