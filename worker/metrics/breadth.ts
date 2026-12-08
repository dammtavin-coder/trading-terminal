export const BUCKETS = ["<-10%", "-10–-5%", "-5–-2%", "-2–0%", "~0%", "0–2%", "2–5%", "5–10%", ">10%"] as const;

/** "~0" means within ±0.05% (unchanged). */
export function bucketOf(chg: number): number {
  if (chg < -10) return 0;
  if (chg < -5) return 1;
  if (chg < -2) return 2;
  if (chg < -0.05) return 3;
  if (chg <= 0.05) return 4;
  if (chg < 2) return 5;
  if (chg < 5) return 6;
  if (chg < 10) return 7;
  return 8;
}

export function breadth(changes: number[]) {
  const counts = new Array(BUCKETS.length).fill(0);
  let adv = 0, dec = 0;
  for (const c of changes) {
    counts[bucketOf(c)]++;
    if (c > 0.05) adv++;
    else if (c < -0.05) dec++;
  }
  return { counts, advancers: adv, decliners: dec, total: changes.length };
}
