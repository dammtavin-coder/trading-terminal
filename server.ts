// One process runs everything (Render's free plan has no separate background workers):
//   • the Next.js website
//   • the data engine (worker/engine.ts)
//   • /api/* JSON endpoints and a WebSocket at /ws for live updates
//   • accounts: sign up / log in (each person has their own watchlist, picks and alerts)
//   • keep-awake pings during market hours on Render
import "./worker/env";
import http from "node:http";
import crypto from "node:crypto";
import next from "next";
import { WebSocketServer, WebSocket } from "ws";
import { getEngine, type Engine } from "./worker/engine";
import type { User } from "./lib/types";
import { handleApi } from "./worker/api";
import { et } from "./worker/metrics/time";
import { log } from "./worker/util";

const dev = process.argv.includes("--dev");
const port = Number(process.env.PORT || 3000);
const app = next({ dev });
const handle = app.getRequestHandler();

// ------------------------------------------------------------------ accounts
// Anyone can create an account on the login page. Set SIGNUP_CODE to require an invite code,
// so only people you give the code to can sign up. Passwords are stored as scrypt hashes.
// If APP_EMAIL + APP_PASSWORD are set, that account is created automatically on first start.
const SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString("hex");
const SIGNUP_CODE = process.env.SIGNUP_CODE || "";
const COOKIE = "tt_session";
const MONTH = 30 * 86400;

const sign = (v: string) => crypto.createHmac("sha256", SECRET).update(v).digest("base64url");
const sameText = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
function makeToken(uid: number) {
  const v = `${uid}.${Date.now() + MONTH * 1000}`;
  return `${v}.${sign(v)}`;
}
function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString("hex")}`;
}
function checkPassword(pw: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  return sameText(crypto.scryptSync(pw, salt, 64).toString("hex"), hash);
}
function cookieOf(req: http.IncomingMessage) {
  const m = (req.headers.cookie || "").match(new RegExp(`${COOKIE}=([^;]+)`));
  return m?.[1];
}
/** The logged-in user for this request, or null. */
function userOf(req: http.IncomingMessage, engine: Engine): User | null {
  const t = cookieOf(req);
  if (!t) return null;
  const [uid, exp, sig] = t.split(".");
  if (!uid || !exp || !sig || !sameText(sig, sign(`${uid}.${exp}`)) || Number(exp) < Date.now()) return null;
  return engine.users.get(Number(uid)) ?? null;
}
const PUBLIC = [/^\/login/, /^\/_next\//, /^\/icon\.svg$/, /^\/api\/(login|signup|health|session)$/, /^\/favicon/];

// slow down password guessing, per visitor
const failures = new Map<string, number>();
const ipOf = (req: http.IncomingMessage) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();

async function readJson(req: http.IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > 10_000) throw new Error("too big"); chunks.push(c as Buffer); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}
function sendJson(res: http.ServerResponse, code: number, body: unknown, cookie?: string) {
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (cookie) headers["set-cookie"] = cookie;
  res.writeHead(code, headers).end(JSON.stringify(body));
}
const sessionCookie = (uid: number) => `${COOKIE}=${makeToken(uid)}; HttpOnly; Path=/; Max-Age=${MONTH}; SameSite=Lax${process.env.RENDER ? "; Secure" : ""}`;

async function login(req: http.IncomingMessage, res: http.ServerResponse, engine: Engine) {
  const ip = ipOf(req);
  const body = await readJson(req);
  await new Promise((r) => setTimeout(r, Math.min(failures.get(ip) ?? 0, 10) * 300));
  const email = String(body.email || "").trim().toLowerCase();
  const u = email ? await engine.store.userByEmail(email) : null;
  if (u && checkPassword(String(body.password || ""), u.passHash)) {
    failures.delete(ip);
    return sendJson(res, 200, { ok: true }, sessionCookie(u.id));
  }
  failures.set(ip, (failures.get(ip) ?? 0) + 1);
  sendJson(res, 401, { error: "Wrong email or password" });
}

async function signup(req: http.IncomingMessage, res: http.ServerResponse, engine: Engine) {
  const ip = ipOf(req);
  const body = await readJson(req);
  await new Promise((r) => setTimeout(r, Math.min(failures.get(ip) ?? 0, 10) * 300));
  const name = String(body.name || "").trim().slice(0, 32);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (SIGNUP_CODE && !sameText(String(body.code || ""), SIGNUP_CODE)) {
    failures.set(ip, (failures.get(ip) ?? 0) + 1);
    return sendJson(res, 400, { error: "That invite code isn't right" });
  }
  if (!name) return sendJson(res, 400, { error: "Enter your name" });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { error: "Enter a valid email" });
  if (password.length < 8) return sendJson(res, 400, { error: "Password must be at least 8 characters" });
  if (await engine.store.userByEmail(email)) return sendJson(res, 400, { error: "An account with that email already exists — log in instead" });
  const u = await engine.store.createUser(email, name, hashPassword(password));
  await engine.reloadUser();
  log("server", `new account #${u.id}`);
  sendJson(res, 200, { ok: true }, sessionCookie(u.id));
}

/** Creates the APP_EMAIL / APP_PASSWORD account the first time, if those are set. */
async function ensureOwner(engine: Engine) {
  const email = (process.env.APP_EMAIL || "").trim().toLowerCase();
  const pw = process.env.APP_PASSWORD || "";
  if (!email || !pw || (await engine.store.userByEmail(email))) return;
  await engine.store.createUser(email, email.split("@")[0], hashPassword(pw));
  await engine.reloadUser();
  log("server", "created the APP_EMAIL account");
}

// ------------------------------------------------------------------ start
async function main() {
  await app.prepare();
  const engine = getEngine();
  await engine.start();
  await ensureOwner(engine);

  const server = http.createServer(async (req, res) => {
    const path = (req.url || "/").split("?")[0];
    try {
      if (path === "/api/login" && req.method === "POST") return await login(req, res, engine);
      if (path === "/api/signup" && req.method === "POST") return await signup(req, res, engine);
    } catch {
      return sendJson(res, 400, { error: "Bad request" });
    }
    if (path === "/api/logout") {
      res.writeHead(302, { "set-cookie": `${COOKIE}=; Path=/; Max-Age=0`, location: "/login" });
      return res.end();
    }
    // Render's health check (not logged in): must answer, or Render rolls the deploy back
    if (path === "/api/health") return sendJson(res, 200, { ok: true, uptime: engine.uptime() });
    const user = userOf(req, engine);
    if (path === "/api/session") return sendJson(res, 200, { user, signupCode: !!SIGNUP_CODE });
    if (!user && !PUBLIC.some((r) => r.test(path))) {
      if (path.startsWith("/api/")) return sendJson(res, 401, { error: "login required" });
      res.writeHead(302, { location: "/login" });
      return res.end();
    }
    if (path.startsWith("/api/") && user) return handleApi(engine, user, req, res);
    return handle(req, res);
  });

  // live updates
  const wss = new WebSocketServer({ noServer: true });
  const owner = new WeakMap<WebSocket, number>(); // which user each live connection belongs to
  server.on("upgrade", (req, socket, head) => {
    const user = req.url?.startsWith("/ws") ? userOf(req, engine) : null;
    if (user) wss.handleUpgrade(req, socket, head, (ws) => { owner.set(ws, user.id); wss.emit("connection", ws, req); });
    else if (!req.url?.startsWith("/_next")) socket.destroy();
  });
  wss.on("connection", (ws) => {
    ws.send(JSON.stringify({ type: "hello", provider: engine.providerInfo(), state: engine.state, versions: engine.versions, indices: engine.indices() }));
  });
  engine.on((msg) => {
    const data = JSON.stringify(msg);
    const only = "userId" in msg ? msg.userId : undefined; // personal alerts go only to their owner
    for (const c of wss.clients) if (c.readyState === WebSocket.OPEN && (only == null || owner.get(c) === only)) c.send(data);
  });
  // heartbeat so proxies don't drop idle sockets
  setInterval(() => { for (const c of wss.clients) if (c.readyState === WebSocket.OPEN) c.ping(); }, 25_000);

  server.listen(port, () => log("server", `Tavin Terminal on http://localhost:${port}${SIGNUP_CODE ? "  (sign-up needs the invite code)" : "  (anyone can sign up: set SIGNUP_CODE to require an invite code)"}`));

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
