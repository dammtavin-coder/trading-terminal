// One process runs everything (Render's free plan has no separate background workers):
//   • the Next.js website
//   • the data engine (worker/engine.ts)
//   • /api/* JSON endpoints and a WebSocket at /ws for live updates
//   • login (one user: APP_EMAIL / APP_PASSWORD)
//   • keep-awake pings during market hours on Render
import "./worker/env";
import http from "node:http";
import crypto from "node:crypto";
import next from "next";
import { WebSocketServer, WebSocket } from "ws";
import { getEngine } from "./worker/engine";
import { handleApi } from "./worker/api";
import { et } from "./worker/metrics/time";
import { log } from "./worker/util";

const dev = process.argv.includes("--dev");
const port = Number(process.env.PORT || 3000);
const app = next({ dev });
const handle = app.getRequestHandler();

// ------------------------------------------------------------------ login (single user)
const EMAIL = (process.env.APP_EMAIL || "").toLowerCase();
const PASSWORD = process.env.APP_PASSWORD || "";
const SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString("hex");
const authOn = !!PASSWORD;
const COOKIE = "tt_session";
const MONTH = 30 * 86400;

const sign = (v: string) => crypto.createHmac("sha256", SECRET).update(v).digest("base64url");
function makeToken() {
  const v = `${Date.now() + MONTH * 1000}`;
  return `${v}.${sign(v)}`;
}
function validToken(t?: string) {
  if (!t) return false;
  const [v, s] = t.split(".");
  if (!v || !s) return false;
  const good = sign(v);
  return s.length === good.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good)) && Number(v) > Date.now();
}
function cookieOf(req: http.IncomingMessage) {
  const m = (req.headers.cookie || "").match(new RegExp(`${COOKIE}=([^;]+)`));
  return m?.[1];
}
const loggedIn = (req: http.IncomingMessage) => !authOn || validToken(cookieOf(req));
const PUBLIC = [/^\/login/, /^\/_next\//, /^\/icon\.svg$/, /^\/api\/(login|health)$/, /^\/favicon/];

let failures = 0;
async function login(req: http.IncomingMessage, res: http.ServerResponse) {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  await new Promise((r) => setTimeout(r, Math.min(failures, 10) * 300)); // slows down password guessing
  const eq = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  if (authOn && eq(String(body.email || "").toLowerCase(), EMAIL) && eq(String(body.password || ""), PASSWORD)) {
    failures = 0;
    const secure = process.env.RENDER ? "; Secure" : "";
    res.writeHead(200, { "set-cookie": `${COOKIE}=${makeToken()}; HttpOnly; Path=/; Max-Age=${MONTH}; SameSite=Lax${secure}`, "content-type": "application/json" });
    res.end('{"ok":true}');
  } else {
    failures++;
    res.writeHead(401, { "content-type": "application/json" }).end('{"error":"Wrong email or password"}');
  }
}

// ------------------------------------------------------------------ start
async function main() {
  await app.prepare();
  const engine = getEngine();
  await engine.start();

  const server = http.createServer(async (req, res) => {
    const path = (req.url || "/").split("?")[0];
    if (path === "/api/login" && req.method === "POST") return login(req, res);
    if (path === "/api/logout") {
      res.writeHead(302, { "set-cookie": `${COOKIE}=; Path=/; Max-Age=0`, location: "/login" });
      return res.end();
    }
    if (!loggedIn(req) && !PUBLIC.some((r) => r.test(path))) {
      if (path.startsWith("/api/")) return res.writeHead(401).end('{"error":"login required"}');
      res.writeHead(302, { location: "/login" });
      return res.end();
    }
    if (path === "/api/session") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ authOn, email: authOn ? EMAIL : null }));
    }
    if (path.startsWith("/api/")) return handleApi(engine, req, res);
    return handle(req, res);
  });

  // live updates
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    if (req.url?.startsWith("/ws") && loggedIn(req)) wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
    else if (!req.url?.startsWith("/_next")) socket.destroy();
  });
  wss.on("connection", (ws) => {
    ws.send(JSON.stringify({ type: "hello", provider: engine.providerInfo(), state: engine.state, versions: engine.versions, indices: engine.indices() }));
  });
  engine.on((msg) => {
    const data = JSON.stringify(msg);
    for (const c of wss.clients) if (c.readyState === WebSocket.OPEN) c.send(data);
  });
  // heartbeat so proxies don't drop idle sockets
  setInterval(() => { for (const c of wss.clients) if (c.readyState === WebSocket.OPEN) c.ping(); }, 25_000);

  server.listen(port, () => log("server", `Tavin Terminal on http://localhost:${port}${authOn ? "" : "  (login off: set APP_PASSWORD to require one)"}`));

  // Render's free plan sleeps after 15 min without visitors. Keep the app awake on weekdays
  // 3:50 AM – 8:15 PM ET by visiting ourselves; it sleeps nights and weekends to save free hours.
  const self = process.env.RENDER_EXTERNAL_URL;
  if (self) {
    setInterval(() => {
      const now = et(Date.now());
      const wd = new Date().toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short" });
      if (wd !== "Sat" && wd !== "Sun" && now.min >= 230 && now.min < 1215) fetch(`${self}/api/health`).catch(() => {});
    }, 10 * 60_000);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
