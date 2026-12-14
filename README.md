# PoolScout Agent

**▶ Live console:** https://cheynax.github.io/poolscout-agent/ · **🎬 Demo video (1:05):** https://youtu.be/pZNXYnoFbS8 · **📰 Latest brief:** [`briefs/latest.md`](briefs/latest.md)

**An autonomous new-pool scout for Solana.** PoolScout scans CoinGecko/GeckoTerminal
new + trending pools on its own schedule, checks mint & freeze authority on-chain,
applies nine deterministic risk rules, and publishes a short brief where **every number
traces back to its source** — plus a machine-readable decision log of every verdict.

It never trades, never signs, never asks for a wallet. It reports, with receipts.

![PoolScout console](docs/screenshots/console.png)

Built for the **Superteam Earn × CoinGecko Long Tail hackathon — AI Agents track**
(Dec 2026). Track idea it implements: *"New-pool scout: screens new Solana pools
against your rules, drops obvious risks (mint authority still live, thin liquidity)
and posts a short daily brief."*

## How the autonomy works

Three independent loops run the same agent core (`src/agent/`), no human required:

1. **GitHub Actions cron** (`.github/workflows/scout.yml`) — scheduled hourly; each
   run executes the test suite, runs one scout pass, and commits the brief +
   decision log to [`briefs/`](briefs/). The repo history *is* the agent's
   publication record. (GitHub may delay or drop scheduled runs on new repos —
   every brief carries its own timestamp, so the record stays honest.)
2. **CLI watch loop** — `npm run watch` repeats a run every 60 minutes locally.
3. **Web console** — the live page runs the agent in-browser on load and re-runs
   every 10 minutes, showing a countdown to the next autonomous run.

Each run: fetch new pools (3 pages) + trending pools from GeckoTerminal →
de-duplicate → batch-check mint/freeze authorities via Solana RPC
`getMultipleAccounts` (parsing the 82-byte mint account directly) → evaluate →
rank → write brief + log.

## The nine rules

| Rule | Threshold | Why |
|---|---|---|
| Liquidity | reserve ≥ $5,000 | exit must be possible |
| FDV band | $10K–$5M | long-tail only, not already discovered |
| Age | 2m–48h | skip the first sniper seconds and stale pools |
| Buys (1h) | ≥ 5 | real demand, not one wallet |
| Unique traders (1h) | ≥ 5 | breadth, not wash flow |
| Sell ratio (1h) | ≤ 0.75 | not one-sided distribution |
| Volume (1h) | ≥ $500 | actual market activity |
| Mint authority | must be renounced (null on-chain) | supply cannot be inflated after you buy |
| Freeze authority | must be renounced (null on-chain) | your tokens cannot be frozen in your wallet |

Verdicts: **ACCEPT** (all pass) · **WATCH** (only soft fails — e.g. authority could
not be checked because RPC was down; *unchecked is never treated as safe*) ·
**REJECT** (any hard fail). Every verdict lists each check with the exact number
that produced it.

## Grounded by construction

- The brief is generated **only** from the run payload — no LLM, no invented numbers.
- Every pool section ends with its GeckoTerminal source URL and mint/pool addresses.
- The brief footer records endpoints, timestamps, the rule set, and any RPC
  degradation, so a reader can reproduce the run.
- `briefs/decision-log.jsonl` appends one JSON record per run: every pool, verdict,
  score, and failed checks.

## Run it yourself

```bash
npm test          # 9 unit tests (rules, mint parsing, end-to-end mocked run)
npm run scout     # one live scan → briefs/<timestamp>.md + briefs/latest.md
npm run watch     # autonomous loop, hourly
npm run serve     # web console at http://localhost:4173
```

Zero runtime dependencies. Node ≥ 20. No API key required (public GeckoTerminal +
Solana RPC); the data layer is CoinGecko's onchain surface throughout.

## Layout

```
src/agent/rules.mjs    rules engine (pure, deterministic)
src/agent/scout.mjs    GeckoTerminal + Solana RPC data layer, mint parsing
src/agent/brief.mjs    brief + decision-log writers
bin/poolscout.mjs      CLI agent loop
web/app.mjs            in-browser console (same core)
.github/workflows/     hourly autonomous brief publication
briefs/                published briefs + decision log
test/                  node:test suite
```

## Honest limits

- Public GeckoTerminal data lags seconds-to-minutes; a pool can change between
  scan and reading. The brief timestamp is the truth boundary.
- Authority checks cover mint/freeze only — holder concentration and honeypot
  behaviour are not in the public payload and are not claimed.
- ACCEPT means "passed these nine rules at scan time", nothing more.
  Not financial advice.

MIT licensed.
