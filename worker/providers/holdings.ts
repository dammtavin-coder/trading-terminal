// Official daily holdings for SPDR ETFs (XLK, XLF … XOP, KRE …) from ssga.com — free, no key.
import readXlsxFile from "read-excel-file/node";
import { fetchRetry } from "../util";

export async function spdrHoldings(etf: string): Promise<string[]> {
  const url = `https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-${etf.toLowerCase()}.xlsx`;
  const res = await fetchRetry(url, { headers: { "User-Agent": process.env.SEC_USER_AGENT || "TavinTerminal" } });
  const buf = Buffer.from(await res.arrayBuffer());
  const sheets: any = await readXlsxFile(buf);
  const rows: any[][] = Array.isArray(sheets) && sheets[0]?.data ? sheets[0].data : sheets;
  const header = rows.findIndex((r) => Array.isArray(r) && r.includes("Ticker"));
  if (header < 0) return [];
  const col = rows[header].indexOf("Ticker");
  const out: string[] = [];
  for (const r of rows.slice(header + 1)) {
    const t = r?.[col];
    if (t == null) break;
    const s = String(t).trim().toUpperCase().replace(".", "-");
    if (/^[A-Z]{1,5}$/.test(s)) out.push(s);
  }
  return out;
}
