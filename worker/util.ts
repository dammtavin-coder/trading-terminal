export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Simple "at most N requests per window" limiter shared by every call to one provider. */
export class RateLimiter {
  private stamps: number[] = [];
  constructor(private max: number, private windowMs: number) {}
  async take(): Promise<void> {
    for (;;) {
      const now = Date.now();
      while (this.stamps.length && now - this.stamps[0] > this.windowMs) this.stamps.shift();
      if (this.stamps.length < this.max) { this.stamps.push(now); return; }
      await sleep(this.windowMs - (now - this.stamps[0]) + 5);
    }
  }
}

export class HttpError extends Error {
  constructor(public status: number, public body: string, url: string) {
    super(`HTTP ${status} for ${url.replace(/([?&](?:token|apiKey)=)[^&]+/g, "$1***")}: ${body.slice(0, 200)}`);
  }
}

/** fetch with timeout + retries on network errors / 429 / 5xx */
export async function fetchRetry(url: string, init: RequestInit = {}, opts: { retries?: number; timeoutMs?: number; limiter?: RateLimiter } = {}): Promise<Response> {
  const retries = opts.retries ?? 3;
  for (let attempt = 0; ; attempt++) {
    await opts.limiter?.take();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 20_000);
    try {
      const res = await fetch(url, { ...init, signal: ctl.signal });
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await sleep(1000 * 2 ** attempt + Math.random() * 300);
        continue;
      }
      if (!res.ok) throw new HttpError(res.status, await res.text().catch(() => ""), url);
      return res;
    } catch (e) {
      if (e instanceof HttpError || attempt >= retries) throw e;
      await sleep(1000 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
}

export const fetchJson = async <T = any>(url: string, init?: RequestInit, opts?: Parameters<typeof fetchRetry>[2]): Promise<T> =>
  (await fetchRetry(url, init, opts)).json() as Promise<T>;

export function log(scope: string, ...args: unknown[]) {
  console.log(`[${new Date().toISOString().slice(11, 19)}] [${scope}]`, ...args);
}
