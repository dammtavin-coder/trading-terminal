// Free press-release RSS feeds (no key). Tickers come from "(NASDAQ: ABC)" style text.
// Tested Dec 2026: PR Newswire works. Business Wire switched its free feed off, and GlobeNewswire,
// ACCESS Newswire and Newsfile turn away automated readers, so Benzinga (via Alpaca) and Finnhub
// news cover those wires instead. Add more feeds here if you find working ones.
import { XMLParser } from "fast-xml-parser";
import { fetchRetry } from "../util";
import { extractTickers } from "../metrics/news";
import type { RawNews } from "./types";

export const RSS_FEEDS = [{ source: "PRNewswire", url: "https://www.prnewswire.com/rss/news-releases-list.rss" }];

const parser = new XMLParser({ ignoreAttributes: false });
const strip = (s: unknown) =>
  String(s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

export async function fetchRss(feed: { source: string; url: string }): Promise<RawNews[]> {
  const ua = process.env.SEC_USER_AGENT || "TavinTerminal";
  const xml = await (await fetchRetry(feed.url, { headers: { "User-Agent": ua } })).text();
  const raw = parser.parse(xml)?.rss?.channel?.item || [];
  const items: any[] = Array.isArray(raw) ? raw : [raw];
  return items.map((it) => {
    const desc = strip(it.description);
    const title = strip(it.title);
    const guid = typeof it.guid === "object" ? it.guid["#text"] : it.guid;
    return {
      id: `rss-${String(guid || it.link)}`,
      ts: Date.parse(it.pubDate),
      headline: title,
      summary: desc,
      source: feed.source,
      author: feed.source,
      url: String(it.link || ""),
      symbols: extractTickers(`${title} ${desc}`),
    };
  });
}
