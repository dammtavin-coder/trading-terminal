# Tavin Terminal

A live stock trading terminal: Dashboard, Live Scanner, Extended Hours, Day 2/3, Sector Heat Map, News, Form 4, Community chat and Settings.
Every number comes from a real data feed. If a number isn't available you'll see **—**, never a made-up value.

---

## What it costs: $0

| Service | What it does | Plan |
|---|---|---|
| **Render** | Hosts the website | Free |
| **Turso** | Saves your picks, watchlist, alerts and chat | Free |
| **Alpaca** | Stock prices, volume, charts, Benzinga news | Free "Basic" |
| **Finnhub** | Extra news and live trades, market caps | Free |
| **SEC EDGAR** | Insider buying/selling (Form 4) | Free, no key |
| **PR Newswire** | Press releases | Free, no key |

### What "free" means for the data
- **Prices** are live (from the IEX exchange).
- **Volume, RVOL, pre-market and after-hours highs/lows and sparklines** come from the full market, but are **15 minutes delayed**. They're labeled "15m".
- If you ever pay for Alpaca's "Algo Trader Plus" ($99/mo), change `ALPACA_FEED` to `sip` and everything becomes fully live. No other changes are needed.

---

## Step 1: Get your free keys (about 10 minutes)

### Alpaca (market data)
1. Go to **https://alpaca.markets** and click **Sign Up**.
2. After you log in, switch to **Paper Trading** (top-left). It's free and needs no money.
3. On the home page, find **API Keys** on the right and click **Generate New Keys**.
4. Copy both the **Key** and the **Secret**. The secret is only shown once.

### Finnhub (news)
1. Go to **https://finnhub.io/register** and sign up.
2. Your **API key** is on the dashboard. Copy it.

### Turso (database)
1. Go to **https://turso.tech** and sign up. Signing in with GitHub is easiest.
2. Click **Create Database** and name it `trading-terminal`.
3. Open the database and copy the **URL**. It starts with `libsql://`.
4. Click **Generate Token** (or **Create Token**) and copy it.

---

## Step 2: Put it online with Render

1. Go to **https://dashboard.render.com**.
2. Click **New +** → **Blueprint**.
3. Pick the GitHub repo **trading-terminal**, then click **Connect**.
4. Render reads `render.yaml` and creates a web service called **trading-terminal**. It asks you to fill in these values. Paste your keys here, into Render, and **never** into a chat or GitHub:

| Name | What to paste |
|---|---|
| `SIGNUP_CODE` | An invite code you make up, like `tavin-2026`. Only people you give it to can create an account. |
| `APP_EMAIL` / `APP_PASSWORD` | Optional: leave blank and just click **Create account** on the site |
| `ALPACA_KEY_ID` | Alpaca **Key** |
| `ALPACA_SECRET_KEY` | Alpaca **Secret** |
| `FINNHUB_API_KEY` | Finnhub key |
| `TURSO_DATABASE_URL` | Turso URL (`libsql://…`) |
| `TURSO_AUTH_TOKEN` | Turso token |
| `SEC_USER_AGENT` | `TavinTerminal your@email.com` |

5. Click **Apply**. The first build takes about 5 minutes.
6. Your site will be at **https://trading-terminal.onrender.com** (or the name Render shows at the top).
7. Open it, click **Create account** (enter your invite code), then go to **Settings → Data status** to check every feed is green.

To change a key later: Render → **trading-terminal** → **Environment** → edit → **Save**. It restarts by itself.

### About Render's free plan
- The site **sleeps after 15 minutes** with no visitors. The first visit after that takes about 1 minute to wake up.
- To avoid that during trading hours, the app keeps itself awake on weekdays from **3:50 AM to 8:15 PM ET**. A GitHub Action (`.github/workflows/wake.yml`) wakes it at 3:50 AM.
- Render gives **750 free hours a month, shared by all your free services**. This app uses about 360. If your other free app (Meridian) also stays awake all the time, the two together can run out near the end of the month.
- If your site isn't `trading-terminal.onrender.com`, open GitHub → repo **Settings → Secrets and variables → Actions → Variables** and add `APP_URL` with your real address.

---

## Running it on your own computer (optional)

You need **Node.js 20 or newer** from https://nodejs.org.

```bash
npm install
```

```bash
cp .env.example .env.local
```

Open `.env.local` in a text editor, paste your keys, and save. If you leave out `TURSO_…`, it saves to a local file in `data/` instead.

```bash
npm run dev
```

Then open http://localhost:3000.

Other commands:

```bash
npm test
```

```bash
npm run check
```

`npm test` runs the math tests (RVOL, EMA, scores and so on). `npm run check` makes one call to each data source to confirm your keys work.

---

## How it's built (for the curious)

- **One Node process** (`server.ts`) runs the website, the data engine, the API (`/api/*`) and a WebSocket (`/ws`) that pushes updates to your browser.
- `worker/providers/`: one file per data source, all behind the same interface. Swapping Alpaca for Polygon is a one-line change (`DATA_PROVIDER`).
- `worker/metrics/`: all the math, with tests and the formulas written in comments. Includes RVOL by time of day, the 8 EMA, PDH/PDL, inside/outside days, Day 2/3 tracking, Rotation Score and Setup Score.
- `config/sectors.ts`: the 36 ETFs on the Heat Map. Add or remove ETFs here. The 16 SPDR ETFs load their real holdings from State Street. The others use hand-picked ticker lists you can edit.
- `config/settings.ts`: thresholds such as gap %, the Day 1 move size and default filters.
- Charts use [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/).

### Known limits
- GlobeNewswire, Business Wire and Accesswire don't offer free feeds that allow apps, so they're not included. Benzinga (through Alpaca), Finnhub and PR Newswire are.
- Browser notifications only work while the site is open in a tab.
- Accounts: anyone with your invite code can sign up. Each person gets their own watchlist, picks, alerts and display name; market data, news and the Community chat are shared. There's no "forgot password" email yet.
