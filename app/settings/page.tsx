"use client";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { useSettings } from "@/lib/settings";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { post, useApi } from "@/lib/api";

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="text-2xs font-bold uppercase tracking-[0.12em] text-muted">{label}</div>
      {children}
    </div>
  );
}
function Box({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="text-[15px] font-semibold">{title}</div>
      <p className="mb-4 mt-1 text-[13px] leading-relaxed text-muted">{text}</p>
      {children}
    </div>
  );
}
function OnOff({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-line p-1">
      {[true, false].map((v) => (
        <button
          key={String(v)}
          onClick={() => onChange(v)}
          className={clsx("w-[72px] rounded-md py-2 text-[13px]", value === v ? "bg-raised font-semibold" : "text-muted hover:text-fg")}
        >
          {v ? "On" : "Off"}
        </button>
      ))}
    </div>
  );
}
/** Tiny candle preview drawn with plain divs (no data — it's a style sample). */
function CandlePreview({ up, down }: { up: string; down: string }) {
  const c = [
    [0, 10, 4, 7], [1, 14, 8, 11], [0, 16, 12, 14], [1, 12, 10, 11], [1, 10, 4, 7],
    [1, 8, 2, 4], [0, 9, 3, 6], [1, 6, 0, 2],
  ]; // [isDown, low, high, bodyTop] in px offsets — purely decorative
  return (
    <div className="flex h-14 items-center justify-center gap-[6px] rounded-lg bg-bg/70">
      {c.map(([d, lo, hi, top], i) => (
        <div key={i} className="relative w-[7px]" style={{ height: 24 }}>
          <div className="absolute left-[3px] w-px" style={{ top: hi, bottom: 24 - lo - 6, background: d ? down : up }} />
          <div className="absolute inset-x-0 rounded-[1px]" style={{ top: top + 2, height: 8, background: d ? down : up }} />
        </div>
      ))}
    </div>
  );
}

export default function SettingsPage() {
  const [s, update] = useSettings();
  const [name, setName] = useState("");
  const [perm, setPerm] = useState<string>("default");
  const { data: me, reload } = useApi<{ displayName: string }>("/api/me", ["user"]);
  const { data: status } = useApi<any>("/api/status", ["market"]);
  const saved = me?.displayName ?? s.displayName;
  useEffect(() => setName(saved), [saved]);
  useEffect(() => {
    if ("Notification" in window) setPerm(Notification.permission);
    else setPerm("unsupported");
  }, []);

  const dirty = name.trim() !== saved && name.trim().length > 0;

  return (
    <div className="rounded-2xl border border-line bg-panel px-4 py-5 sm:px-6">
      <div className="mb-6 flex items-baseline gap-3">
        <h2 className="text-[16px] font-semibold">Settings</h2>
        <span className="text-[12px] text-muted">Saved on this device</span>
      </div>

      <div className="flex max-w-[600px] flex-col gap-7">
        <Section label="Profile">
          <Box title="Display name" text="What Tavin Terminal calls you: in the sidebar, on the dashboard and in Community. Saved to your account, so it is the same on every device.">
            <div className="flex gap-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={32}
                className="w-full max-w-xs rounded-lg border border-line bg-bg/60 px-3 py-2 text-[13px] outline-none focus:border-accent"
              />
              <button
                disabled={!dirty}
                onClick={async () => { update({ displayName: name.trim() }); await post("/api/me", { displayName: name.trim() }); reload(); }}
                className="rounded-lg bg-accent px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </Box>
        </Section>

        <Section label="Chart">
          <Box title="Candle style" text="Recolours candles, wicks and volume. Level lines and tables stay green and red.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([
                ["classic", "Classic", "Green up, red down", "#22c55e", "#f05252"],
                ["alt", "Alt", "Blue up, cream down", "#3b9be8", "#efe6c4"],
              ] as const).map(([id, title, sub, up, down]) => (
                <button
                  key={id}
                  onClick={() => update({ candleStyle: id })}
                  className={clsx(
                    "rounded-xl border p-2.5 text-left",
                    s.candleStyle === id ? "border-accent/70 bg-raised" : "border-line hover:bg-raised/40"
                  )}
                >
                  <CandlePreview up={up} down={down} />
                  <div className="mt-2 text-[13px] font-semibold">{title}</div>
                  <div className="text-2xs text-muted">{sub}</div>
                </button>
              ))}
            </div>
          </Box>
        </Section>

        <Section label="Watchlist">
          <Box
            title="Ask before removing"
            text="My Watchlist on the dashboard and the Alerts bell ask before removing a ticker or a price alert. Turn this off to remove on the click. Remove all always asks."
          >
            <OnOff value={s.askBeforeRemoving} onChange={(v) => update({ askBeforeRemoving: v })} />
          </Box>
        </Section>

        <Section label="Notifications">
          <Box
            title="Alert notifications"
            text="Get your price alerts, catalyst news on watchlist names and Community messages sent as alerts on this device. Your alerts themselves are under the bell in the top bar."
          >
            {perm === "granted" ? (
              <div className="text-[13px] text-up">Alert notifications are on for this device.</div>
            ) : perm === "denied" ? (
              <div className="text-[13px] text-warn">Blocked in your browser. Allow notifications for this site in the browser's site settings.</div>
            ) : perm === "unsupported" ? (
              <div className="text-[13px] text-muted">This browser doesn't support notifications.</div>
            ) : (
              <button
                onClick={async () => setPerm(await Notification.requestPermission())}
                className="rounded-lg bg-accent/80 px-4 py-2 text-[13px] font-semibold text-white hover:bg-accent"
              >
                Turn alert notifications on
              </button>
            )}
          </Box>
        </Section>

        <Section label="Help">
          <Box title="Tag explanations" text="Hover a tag for a moment on desktop, or press and hold it on a phone, to see what it means.">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[13px] text-muted">
                Try it:
                <span
                  title={s.tagHelp ? "Above PDH: price is trading above the previous day's high." : undefined}
                  className="rounded border border-up/40 bg-up/10 px-1.5 py-0.5 text-2xs font-semibold text-up"
                >
                  Above PDH
                </span>
                <span
                  title={s.tagHelp ? "Inside Day: today's range is fully inside yesterday's high–low range." : undefined}
                  className="rounded border border-line bg-raised px-1.5 py-0.5 text-2xs font-semibold text-muted"
                >
                  Inside Day
                </span>
              </div>
              <OnOff value={s.tagHelp} onChange={(v) => update({ tagHelp: v })} />
            </div>
          </Box>
        </Section>

        <Section label="Appearance">
          <Box title="Theme" text="Also in the sidebar.">
            <ThemeSwitcher variant="wide" />
          </Box>
        </Section>

        <Section label="Data status">
          <Box title="Where your numbers come from" text="Live health of every data source. If something looks wrong, screenshot this box.">
            {!status ? <div className="text-[12px] text-muted">Loading…</div> : (
              <div className="space-y-1.5 text-[12px]">
                <div className="flex justify-between gap-3"><span className="text-muted">Market data</span><span className="text-right">{status.provider.name} — {status.provider.message}</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted">Session</span><span className="num">{status.current ?? "—"} · {status.state}</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted">Stocks scanned</span><span className="num">{status.universe.toLocaleString()} ({status.liquid.toLocaleString()} liquid)</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted">Saved data</span><span className={status.persistentStorage ? "text-up" : "text-warn"}>{status.persistentStorage ? "permanent" : "temporary — add Turso keys"}</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted">Finnhub key</span><span className={status.finnhub ? "text-up" : "text-warn"}>{status.finnhub ? "connected" : "missing"}</span></div>
                {Object.entries(status.status as Record<string, { ok: boolean; at: number; msg: string }>).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 border-t border-line pt-1.5">
                    <span className="text-muted">{k}</span>
                    <span className={clsx("text-right", v.ok ? "text-fg" : "text-down")}>{v.ok ? "✓" : "✗"} {v.msg} <span className="text-faint">· {new Date(v.at).toLocaleTimeString()}</span></span>
                  </div>
                ))}
              </div>
            )}
          </Box>
        </Section>

        <p className="pb-2 text-[12px] text-muted">
          Charts by TradingView Lightweight Charts™. Copyright © 2025 TradingView, Inc.{" "}
          <a className="underline" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
            https://www.tradingview.com/
          </a>
        </p>
      </div>
    </div>
  );
}
