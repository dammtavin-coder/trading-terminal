"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Bell, Hash, Send } from "lucide-react";
import { post, useApi } from "@/lib/api";
import { useLive } from "@/lib/live";
import type { ChatMessage } from "@/lib/types";
import { etTime, etDateShort } from "@/lib/format";
import { Panel, Empty } from "@/components/ui";

const CHANNELS = [
  { id: "general", about: "Anything market-related" },
  { id: "setups", about: "Share a setup you're watching" },
  { id: "alerts", about: "Alerts pop up as notifications" },
];

/** Turns $TSLA into a clickable ticker link. */
function Body({ text }: { text: string }) {
  const { openTicker } = useLive();
  const parts = text.split(/(\$[A-Za-z]{1,5}\b)/g);
  return (
    <>
      {parts.map((p, i) => /^\$[A-Za-z]{1,5}$/.test(p)
        ? <button key={i} onClick={() => openTicker(p.slice(1).toUpperCase())} className="num font-semibold text-accent hover:underline">{p.toUpperCase()}</button>
        : <Fragment key={i}>{p}</Fragment>)}
    </>
  );
}

export default function Community() {
  const live = useLive();
  const [channel, setChannel] = useState("general");
  const [text, setText] = useState("");
  const [asAlert, setAsAlert] = useState(false);
  const [err, setErr] = useState("");
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const { data } = useApi<{ messages: ChatMessage[] }>(`/api/chat?channel=${channel}`, []);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (data) setMsgs([...data.messages].sort((a, b) => a.createdAt - b.createdAt)); }, [data]);
  useEffect(() => live.onChat((m) => {
    if (m.channel === channel) setMsgs((cur) => cur.some((x) => x.id === m.id) ? cur : [...cur, m]);
  }), [live, channel]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);

  const send = async () => {
    if (!text.trim()) return;
    setErr("");
    try { await post("/api/chat", { channel, body: text, isAlert: asAlert || channel === "alerts" }); setText(""); setAsAlert(false); }
    catch (e) { setErr((e as Error).message); }
  };

  let lastDay = "";
  return (
    <div className="grid h-[calc(100vh-130px)] min-h-[420px] grid-rows-[auto_1fr] gap-3 md:grid-cols-[220px_1fr] md:grid-rows-1">
      <Panel className="flex items-start gap-1 overflow-x-auto p-2 md:flex-col md:items-stretch">
        <div className="hidden px-2 pb-1 pt-1 text-[10px] font-bold tracking-wide text-muted md:block">CHANNELS</div>
        {CHANNELS.map((c) => (
          <button key={c.id} onClick={() => setChannel(c.id)} className={clsx("flex shrink-0 items-start gap-2 rounded-lg px-2 py-1.5 text-left", channel === c.id ? "bg-accent/20" : "hover:bg-raised/50")}>
            <Hash size={14} className="mt-0.5 text-muted" />
            <div><div className="text-[13px] font-semibold">{c.id}</div><div className="hidden text-[10px] text-faint md:block">{c.about}</div></div>
          </button>
        ))}
      </Panel>

      <Panel className="flex min-h-0 flex-col overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <Hash size={15} className="text-muted" /><span className="font-semibold">{channel}</span>
          <span className="text-[11px] text-faint">· {CHANNELS.find((c) => c.id === channel)?.about}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {msgs.length === 0 ? <Empty>No messages in #{channel} yet. Say hi — type $TICKER to link a stock.</Empty> : msgs.map((m) => {
            const day = etDateShort(m.createdAt);
            const showDay = day !== lastDay; lastDay = day;
            return (
              <Fragment key={m.id}>
                {showDay && <div className="my-2 text-center text-[10px] font-semibold text-faint">{day}</div>}
                <div className={clsx("mb-2 rounded-lg px-3 py-2", m.isAlert ? "border border-warn/40 bg-warn/10" : "hover:bg-raised/30")}>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-accent/30 text-[11px] font-bold text-accent">{m.author.slice(0, 1).toUpperCase()}</span>
                    <span className="font-semibold">{m.author}</span>
                    <span className="num text-faint">{etTime(m.createdAt, false)}</span>
                    {m.isAlert && <span className="flex items-center gap-0.5 rounded bg-warn/20 px-1 text-[9px] font-bold text-warn"><Bell size={9} /> ALERT</span>}
                  </div>
                  <div className="mt-1 whitespace-pre-wrap break-words pl-8 text-[13px]"><Body text={m.body} /></div>
                </div>
              </Fragment>
            );
          })}
          <div ref={end} />
        </div>
        <div className="border-t border-line p-3">
          {err && <div className="mb-1 text-[11px] text-down">{err}</div>}
          <div className="flex items-end gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={`Message #${channel} — $TICKER links a stock`}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              className="flex-1 resize-none rounded-lg border border-line bg-card px-3 py-2 text-[13px] outline-none focus:border-accent/60" />
            <button onClick={send} className="grid h-10 w-10 place-items-center rounded-lg bg-accent text-white hover:opacity-90" aria-label="Send"><Send size={16} /></button>
          </div>
          {channel !== "alerts" && (
            <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted">
              <input type="checkbox" checked={asAlert} onChange={(e) => setAsAlert(e.target.checked)} /> Send as alert (pops up as a notification)
            </label>
          )}
        </div>
      </Panel>
    </div>
  );
}
