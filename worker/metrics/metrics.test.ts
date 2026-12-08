// Run with:  npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { pct, ema, emaStatus, isInsideDay, isOutsideDay, tagsFor, rangePosition } from "./core";
import { sessionRanges, SLOTS } from "./sessions";
import { averageProfile, rvolAt, rvolFromCurve, marketCurve } from "./rvol";
import { rotationScore, setupScore, marketBias, sectorStatus } from "./scores";
import { bucketOf, breadth } from "./breadth";
import { trackDay2 } from "./day2";
import { classify, isWiim, extractTickers, dedupeKey, reactionLabel, sentiment } from "./news";
import { et } from "./time";
import type { Bar } from "../../lib/types";

const near = (a: number | null, b: number, eps = 1e-6) => assert.ok(a != null && Math.abs(a - b) < eps, `${a} ≈ ${b}`);
// 2026-12-07 is a Monday; ET is UTC-5 in December
const etTs = (h: number, m: number, day = 7) => Date.UTC(2026, 11, day, h + 5, m);
const bar = (t: number, o: number, h: number, l: number, c: number, v: number): Bar => ({ t, o, h, l, c, v });

test("pct change, gap", () => {
  near(pct(110, 100), 10);
  near(pct(90, 100), -10);
  assert.equal(pct(null, 100), null);
  assert.equal(pct(5, 0), null);
});

test("EMA 8 seeds with SMA and weights recent prices", () => {
  assert.equal(ema([1, 2, 3], 8), null);
  near(ema([1, 2, 3, 4, 5, 6, 7, 8], 8), 4.5);
  const e = ema([1, 2, 3, 4, 5, 6, 7, 8, 20], 8)!;
  near(e, 20 * (2 / 9) + 4.5 * (7 / 9));
});

test("8 EMA status: Above / Below / Testing", () => {
  assert.deepEqual(emaStatus(100.3, 100, 0.5)?.label, "Testing");
  assert.deepEqual(emaStatus(102, 100, 0.5)?.label, "Above");
  near(emaStatus(98, 100, 0.5)!.pct, -2);
  assert.equal(emaStatus(null, 100, 0.5), null);
});

test("inside / outside day and tags", () => {
  assert.ok(isInsideDay(10, 9, 11, 8));
  assert.ok(!isInsideDay(12, 9, 11, 8));
  assert.ok(isOutsideDay(12, 7, 11, 8));
  const t = tagsFor({ price: 12, pdh: 11, pdl: 8, pmh: 11.5, pml: 9, dayHigh: 12.5, dayLow: 7.5, gap: 5, hasNews: true, largeGapPct: 4 });
  assert.deepEqual(t, ["Above PDH", "Above PMH", "Outside Day", "Large Gap", "News"]);
  near(rangePosition(9.5, 9, 10), 0.5);
});

test("ET time conversion", () => {
  assert.deepEqual(et(etTs(9, 30)), { date: "2026-12-07", min: 570 });
});

test("session ranges: PMH/PML, opening range, after-hours, cumulative volume", () => {
  const bars = [
    bar(etTs(4, 0), 10, 10.5, 9.8, 10.2, 100),
    bar(etTs(9, 0), 10.2, 11, 10.1, 10.9, 200),
    bar(etTs(9, 30), 11, 11.6, 10.8, 11.4, 1000),
    bar(etTs(10, 0), 11.4, 11.5, 11.0, 11.1, 500),
    bar(etTs(16, 0), 11.1, 11.3, 10.7, 10.8, 300),
    bar(etTs(9, 30, 4), 1, 99, 0.1, 1, 9999), // another day — ignored
  ];
  const r = sessionRanges(bars, "2026-12-07");
  assert.equal(r.pmh, 11); assert.equal(r.pml, 9.8); assert.equal(r.pmVol, 300);
  assert.equal(r.orHigh, 11.6);
  assert.equal(r.regHigh, 11.6); assert.equal(r.regLow, 10.8);
  assert.equal(r.ahHigh, 11.3); assert.equal(r.ahLow, 10.7); assert.equal(r.ahVol, 300);
  assert.equal(r.cumVolBySlot.length, SLOTS);
  assert.equal(r.cumVolBySlot[11], 1300); // through the 09:30 slot
  assert.equal(r.lastSlot, 24);
  assert.deepEqual(r.spark, [10.2, 10.9, 11.4, 11.1, 10.8]);
});

test("time-adjusted RVOL", () => {
  const p = averageProfile([new Array(SLOTS).fill(100), new Array(SLOTS).fill(300)])!;
  near(rvolAt(400, p, 5), 2);
  assert.equal(rvolAt(400, null, 5), null);
  const curve = marketCurve([Array.from({ length: SLOTS }, (_, i) => (i + 1) * 10)])!;
  near(curve[23], 1);
  near(rvolFromCurve(1000, 2000, curve, 11), 1000 / (2000 * (120 / 240)));
});

test("rotation score uses only parts that exist", () => {
  assert.equal(rotationScore({ etfChg: 1, spyChg: 1, pctBeating: 50, pctAdvancing: 50, rvol: 1 }), 50);
  assert.equal(rotationScore({ etfChg: 3, spyChg: 1, pctBeating: null, pctAdvancing: null, rvol: null }), 100);
  assert.equal(rotationScore({ etfChg: null, spyChg: null, pctBeating: null, pctAdvancing: null, rvol: null }), null);
});

test("setup score", () => {
  assert.equal(setupScore({ side: "long", price: 12, pdh: 11, pdl: 9, rvol: 3, newsAgeHours: 2 }), 100);
  assert.equal(setupScore({ side: "short", price: 12, pdh: 11, pdl: 9, rvol: 0, newsAgeHours: null }), 0);
  assert.equal(setupScore({ side: "long", price: 10, pdh: 11, pdl: 9, rvol: 1.5, newsAgeHours: 48 }), 20 + 18 + 12);
});

test("market bias and sector status", () => {
  assert.equal(marketBias(965, 3603, -0.95, -1.58), "Strong Bearish");
  assert.equal(marketBias(3000, 1000, 1, 1.2), "Strong Bullish");
  assert.equal(marketBias(500, 500, 0, 0), "Neutral");
  assert.equal(sectorStatus(1.75, 77), "Strong bullish");
  assert.equal(sectorStatus(-2.2, 16), "Bearish");
});

test("breadth buckets", () => {
  assert.equal(bucketOf(-12), 0); assert.equal(bucketOf(-1), 3); assert.equal(bucketOf(0), 4); assert.equal(bucketOf(11), 8);
  const b = breadth([-12, -1, 0, 1, 3, 7, 15]);
  assert.equal(b.advancers, 4); assert.equal(b.decliners, 2);
  assert.deepEqual(b.counts, [1, 0, 0, 1, 1, 1, 1, 1, 1]);
});

test("Day 2/3 tracker", () => {
  // 20 flat days at $10 / 1M shares, then a +10% day on 3M shares (Day 1)
  const hist: Bar[] = Array.from({ length: 20 }, (_, i) => bar(i, 10, 10.2, 9.8, 10, 1_000_000));
  const dates = hist.map((_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
  hist.push(bar(20, 10, 11.2, 10, 11, 3_000_000)); dates.push("2026-12-04");
  const o = { movePct: 8, volMult: 1.5 };
  const d = trackDay2(hist, dates, { price: 11.5, high: 11.6, low: 11.0, vol: 1e6, date: "2026-12-07" }, o)!;
  assert.equal(d.side, "long"); assert.equal(d.day, 2); assert.equal(d.stage, "Day 2"); assert.equal(d.status, "Confirmed");
  near(d.sinceTrigger, (11.5 / 11 - 1) * 100);
  assert.equal(trackDay2(hist, dates, { price: 9.9, high: 11, low: 9.9, vol: 1e6, date: "x" }, o)!.status, "Broke");
  assert.equal(trackDay2(hist, dates, { price: 11.02, high: 11.1, low: 10.9, vol: 1e6, date: "x" }, o)!.status, "Inside");
  // today is itself a Strong Day 1
  const flat = hist.slice(0, 20);
  assert.equal(trackDay2(flat, dates.slice(0, 20), { price: 9, high: 10, low: 9, vol: 2e6, date: "t" }, o)!.stage, "Day 1");
  assert.equal(trackDay2(flat, dates.slice(0, 20), { price: 10.1, high: 10.2, low: 10, vol: 1e6, date: "t" }, o), null);
});

test("news classification, WIIM, tickers, dedupe, reaction, sentiment", () => {
  assert.equal(classify("SHAREHOLDER ALERT: The M&A Class Action Firm Announces An Investigation of Research Solutions"), "Legal");
  assert.equal(classify("Acme to Acquire Widget Co. for $2 Billion"), "M&A");
  assert.equal(classify("SentinelOne Announces Third Quarter Fiscal Year 2027 Financial Results"), "Earnings");
  assert.equal(classify("Relay Therapeutics Completes FDA Meeting On Phase 3 Design"), "FDA");
  assert.equal(classify("Phunware Signs Landmark Brand-Wide Agreement"), "Deal");
  assert.equal(classify("Morgan Stanley Upgrades Tesla, Raises Price Target"), "Analyst");
  assert.equal(classify("Company Announces Pricing of $50 Million Public Offering"), "Offering");
  assert.ok(isWiim("Why Is Tesla Stock Falling Today?"));
  assert.ok(isWiim("Rivian Shares Are Trading Lower After Recall"));
  assert.ok(!isWiim("Tesla Announces Q3 Deliveries"));
  assert.deepEqual(extractTickers("Research Solutions, Inc. (NASDAQ: RSSS) and Foo Corp (NYSE American: FOO)"), ["RSSS", "FOO"]);
  assert.equal(dedupeKey("Hello, World!  Again"), "hello world again");
  assert.equal(reactionLabel(0.2, 0.5, 4), "NO MOVE YET");
  assert.equal(reactionLabel(-5, 0.5, 4), "HIGH");
  assert.equal(reactionLabel(2, 0.5, 4), "LOW");
  assert.equal(sentiment(-2), "Bearish"); assert.equal(sentiment(0.3), "Chop");
});

test("RVOL at an exact minute interpolates inside the half hour", async () => {
  const { profileAt, rvolAtMinute } = await import("./rvol");
  const { sessionRanges, SLOTS } = await import("./sessions");
  // a stock that usually trades 1,000 shares every half hour from 04:00
  const profile = Array.from({ length: SLOTS }, (_, i) => (i + 1) * 1000);
  assert.equal(profileAt(profile, 4 * 60), null);                 // nothing has traded at 04:00
  assert.equal(profileAt(profile, 10 * 60), 12_000);              // 04:00–10:00 = 12 half hours
  assert.equal(profileAt(profile, 10 * 60 + 15), 12_500);         // halfway through 10:00–10:30
  assert.equal(rvolAtMinute(25_000, profile, 10 * 60 + 15), 2);   // twice the usual volume by 10:15

  // today's 5-minute bars 09:30–10:10 (8 bars of 10k) after 1k shares pre-market
  const day = "2026-12-08";
  const t = (h: number, m: number) => Date.parse(`${day}T05:00:00Z`) + (h * 60 + m) * 60_000; // ET midnight in December = 05:00 UTC
  const bars = [{ t: t(8, 0), o: 1, h: 1, l: 1, c: 1, v: 1000 }];
  for (let i = 0; i < 8; i++) bars.push({ t: t(9, 30 + i * 5), o: 2, h: 2 + i, l: 2, c: 2, v: 10_000 });
  const r = sessionRanges(bars, day, 5);
  assert.equal(r.endMin, 10 * 60 + 10);
  assert.equal(r.totalVol, 81_000);
  assert.equal(r.orDone, true);
  assert.equal(r.orHigh, 7);                                      // highest high of 09:30–10:00 (bars 0..5)
  // a pre-market-only day must not look like a full day
  const pm = sessionRanges(bars.slice(0, 1), day, 5);
  assert.equal(pm.orDone, false);
  assert.equal(pm.endMin, 8 * 60 + 5);
});
