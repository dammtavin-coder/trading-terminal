"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "./live";

export async function post<T = any>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

/**
 * Fetches `path` and refetches whenever the server says data under `keys` changed
 * (market, news, form4, user). Keeps showing the old data while refreshing.
 */
export function useApi<T>(path: string | null, keys: string[] = []) {
  const { versions } = useLive();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const vkey = keys.map((k) => versions[k] ?? 0).join(",");

  const load = useCallback(async () => {
    if (!path) return;
    const my = ++seq.current;
    try {
      const r = await fetch(path, { cache: "no-store" });
      if (r.status === 401) { window.location.href = "/login"; return; }
      const j = await r.json();
      if (my !== seq.current) return;
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setData(j);
      setError(null);
    } catch (e: any) {
      if (my === seq.current) setError(e.message);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => { setLoading(true); load(); }, [load]);
  useEffect(() => { if (vkey) load(); }, [vkey]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, reload: load };
}
