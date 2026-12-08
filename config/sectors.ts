// The sector & theme ETFs on the Sector Heat Map. Edit freely.
//
// holdings: "spdr"   → the worker downloads the fund's official daily holdings file from ssga.com.
//           string[] → a hand-made starting list of US-listed stocks that represent the theme.
//                      These funds' issuers don't offer a free machine-readable file we can use,
//                      so this list is NOT the fund's exact holdings — edit it to taste.

export type SectorEtf = { symbol: string; name: string; isSector?: boolean; holdings: "spdr" | string[] };

export const SECTOR_ETFS: SectorEtf[] = [
  { symbol: "XLC", name: "Comm. Services", isSector: true, holdings: "spdr" },
  { symbol: "XLV", name: "Health Care", isSector: true, holdings: "spdr" },
  { symbol: "XLP", name: "Cons. Staples", isSector: true, holdings: "spdr" },
  { symbol: "XLF", name: "Financials", isSector: true, holdings: "spdr" },
  { symbol: "XLRE", name: "Real Estate", isSector: true, holdings: "spdr" },
  { symbol: "XLU", name: "Utilities", isSector: true, holdings: "spdr" },
  { symbol: "XLE", name: "Energy", isSector: true, holdings: "spdr" },
  { symbol: "XLB", name: "Materials", isSector: true, holdings: "spdr" },
  { symbol: "XLI", name: "Industrials", isSector: true, holdings: "spdr" },
  { symbol: "XLY", name: "Cons. Discretionary", isSector: true, holdings: "spdr" },
  { symbol: "XLK", name: "Technology", isSector: true, holdings: "spdr" },
  { symbol: "XOP", name: "Oil & Gas E&P", holdings: "spdr" },
  { symbol: "XHB", name: "Homebuilders", holdings: "spdr" },
  { symbol: "KRE", name: "Regional Banks", holdings: "spdr" },
  { symbol: "XBI", name: "Biotech", holdings: "spdr" },
  { symbol: "XME", name: "Metals & Mining", holdings: "spdr" },
  { symbol: "FXI", name: "China Large-Cap", holdings: ["BABA", "JD", "BIDU", "NTES", "TCOM", "LI", "PDD", "XPEV", "NIO", "BEKE"] },
  { symbol: "KWEB", name: "China Internet", holdings: ["BABA", "PDD", "JD", "BIDU", "TCOM", "NTES", "BILI", "TME", "BEKE", "FUTU", "YMM", "VIPS", "IQ", "BZ"] },
  { symbol: "GDX", name: "Gold Miners", holdings: ["NEM", "AEM", "B", "WPM", "FNV", "KGC", "AU", "GFI", "RGLD", "PAAS", "AGI", "HMY", "EQX", "IAG", "CDE", "HL"] },
  { symbol: "COPX", name: "Copper Miners", holdings: ["FCX", "SCCO", "TECK", "HBM", "ERO", "TGB"] },
  { symbol: "ITA", name: "Aerospace & Defense", holdings: ["GE", "RTX", "BA", "LMT", "NOC", "GD", "HWM", "TDG", "LHX", "AXON", "TXT", "HEI", "CW", "WWD", "BWXT"] },
  { symbol: "URA", name: "Uranium", holdings: ["CCJ", "NXE", "UEC", "UUUU", "DNN", "LEU", "OKLO", "SMR", "URG", "EU", "NNE"] },
  { symbol: "SKYY", name: "Cloud", holdings: ["ORCL", "MSFT", "AMZN", "GOOGL", "NET", "SNOW", "DDOG", "MDB", "CRM", "NOW", "SHOP", "TWLO", "ANET", "PSTG", "NTNX", "AKAM"] },
  { symbol: "BOTZ", name: "Robotics & AI", holdings: ["NVDA", "ISRG", "ROK", "TER", "CGNX", "PATH", "SYM", "PRCT", "ZBRA"] },
  { symbol: "IGV", name: "Software", holdings: ["MSFT", "ORCL", "CRM", "NOW", "ADBE", "INTU", "PLTR", "PANW", "CRWD", "CDNS", "SNPS", "ADSK", "WDAY", "FTNT", "ROP", "TEAM", "DDOG", "ZS", "HUBS", "APP", "SHOP"] },
  { symbol: "TAN", name: "Solar", holdings: ["FSLR", "ENPH", "NXT", "RUN", "SEDG", "ARRY", "CSIQ", "JKS", "SHLS", "HASI", "CWEN"] },
  { symbol: "GRID", name: "Smart Grid", holdings: ["ETN", "JCI", "PWR", "HUBB", "NVT", "ITRI", "GEV", "VRT", "AYI", "ENPH"] },
  { symbol: "QTUM", name: "Quantum", holdings: ["IONQ", "RGTI", "QBTS", "QUBT", "NVDA", "AMD", "IBM", "GOOGL", "MSFT", "HON", "MU", "INTC"] },
  { symbol: "ARKK", name: "Innovation", holdings: ["TSLA", "COIN", "ROKU", "PLTR", "HOOD", "CRSP", "SHOP", "RBLX", "TEM", "CRCL", "AMD", "BEAM", "TXG"] },
  { symbol: "PAVE", name: "Infrastructure", holdings: ["ETN", "PWR", "MLM", "VMC", "URI", "SRE", "CSX", "NSC", "HWM", "TT", "FAST", "NUE", "STLD", "DE", "EME", "FIX", "PH"] },
  { symbol: "JETS", name: "Airlines", holdings: ["DAL", "UAL", "AAL", "LUV", "ALK", "JBLU", "SKYW", "ALGT", "ULCC", "SNCY"] },
  { symbol: "NASA", name: "Space", holdings: ["RKLB", "ASTS", "LUNR", "PL", "IRDM", "SATS", "BKSY", "RDW", "FLY"] },
  { symbol: "CIBR", name: "Cybersecurity", holdings: ["CRWD", "PANW", "FTNT", "ZS", "OKTA", "NET", "CHKP", "AKAM", "QLYS", "TENB", "RPD", "S", "VRNS", "GEN", "LDOS", "BAH"] },
  { symbol: "SMH", name: "Semis", holdings: ["NVDA", "TSM", "AVGO", "AMD", "ASML", "QCOM", "TXN", "MU", "AMAT", "LRCX", "KLAC", "ADI", "INTC", "MRVL", "NXPI", "MCHP", "ON", "SNPS", "CDNS", "MPWR"] },
  { symbol: "WGMI", name: "Bitcoin Miners", holdings: ["IREN", "CIFR", "WULF", "CLSK", "MARA", "RIOT", "CORZ", "HUT", "BTDR", "BITF", "HIVE", "APLD", "GLXY", "SLNH"] },
  { symbol: "DRAM", name: "Memory", holdings: ["MU", "SNDK", "WDC", "STX", "SIMO", "RMBS"] },
];

export const SECTOR_SYMBOLS = SECTOR_ETFS.filter((e) => e.isSector).map((e) => e.symbol);
export const INDEX_SYMBOLS = ["SPY", "QQQ", "IWM"];
