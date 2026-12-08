// Tunable thresholds. Change a number here and restart.
export const SETTINGS = {
  largeGapPct: 4,              // "Large Gap" tag when |gap| ≥ this
  emaTestingPct: 0.5,          // within ±0.5% of the 8 EMA = "Testing"
  day1MovePct: 8,              // Strong Day 1: move of at least 8% …
  day1VolMult: 1.5,            // … on at least 1.5× average volume
  highImpactPct: 4,            // news reaction "High impact"
  lowImpactPct: 0.5,           // below this = "NO MOVE YET"
  liquidMinPrice: 2,           // the "LIQ" universe used for intraday detail
  liquidMinAdv: 300_000,       // shares/day
};

/** Default filters per page (the "Filters · LIQ · > 2B · > 1M · > 2x" chip). */
export const DEFAULT_FILTERS = {
  scanner: { minPrice: 2, minVol: 1_000_000, minMcap: 2e9, minRvol: 2 },
  extended: { minPrice: 2, minVol: 500_000, minMcap: 2e9, minRvol: 0 },
  day2: { minPrice: 2, minVol: 0, minMcap: 0, minRvol: 0 },
  heatmap: { minPrice: 0, minVol: 0, minMcap: 0, minRvol: 0 },
};
