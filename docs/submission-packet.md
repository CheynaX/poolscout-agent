# Superteam submission packet — PoolScout Agent (AI Agents track)

Deadline: **16 Dec 2026 06:59 WIB** · Listing:
https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/
Prizes: $3,000 / $2,000 / $1,250 USDC + CoinGecko API plans.

## Form answers (paste-ready)

**Project title (pitch style):**
PoolScout Agent — an autonomous scout that screens every new Solana pool against
nine risk rules (including on-chain mint/freeze authority), then publishes a
grounded brief and a full decision log every hour, with every number traceable
to its CoinGecko source.

**Live app:** <deploy URL — see blockers below>
**GitHub repo:** https://github.com/CheynaX/poolscout-agent <create — see blockers>
**Video demo:** docs/poolscout-demo.mp4 (64s, captioned) <upload unlisted YouTube>

**How CoinGecko API is used:**
CoinGecko's onchain surface (GeckoTerminal) is the agent's only market-data
source: new_pools (3 pages, the launch firehose) plus trending_pools (young
pools gaining traction) on Solana — pool age, reserve/liquidity, FDV, 1h
volume, buys/sells and unique traders. Every figure in the published brief
comes from that payload and links back to the pool's GeckoTerminal page.

**How Solana is used:**
For every candidate pool the agent batch-reads the base token's mint account
via Solana mainnet RPC getMultipleAccounts and parses the 82-byte mint layout
directly to determine mint and freeze authority. A pool whose mint or freeze
authority is still live is rejected; if RPC is unavailable the verdict
degrades to WATCH, never ACCEPT.

**Anything else:**
Built solo during the hackathon window. Zero runtime dependencies, 9 unit
tests. Autonomy is real, not a button: a GitHub Actions cron runs the agent
hourly and commits each brief + decision log to the repo; the web console
re-runs itself every 10 minutes. The agent never trades or signs — it
publishes rule outcomes with receipts. This is a different project from my
Trading-track entry (one project, one track).

**Team members' X handles:** @beHa36
**Tweet Link:** (leave blank — X suspended)

## Blockers for parent agent (browser steps)

1. **Create GitHub repo** `CheynaX/poolscout-agent` (public). Connector
   create_repository returned 403 "Resource not accessible by integration";
   gh CLI is not logged in. Create it in Bos Bao's Chrome (github.com/new),
   then push: local repo is committed at ~/workspace/poolscout-agent
   (main, 5472cda+). Push via connector push-files snapshot (text files) or
   git push from Chrome session; screenshots/video are binary — upload via
   GitHub web UI or accept README image via raw link after upload.
   NOTE: hourly Actions cron needs the workflow file in repo + Actions
   enabled (default on) and workflow permissions read/write (Settings →
   Actions → General → Workflow permissions) for the brief commits.
2. **Deploy live app**: Vercel connector is not_connected
   (connect_url https://agent.meta.ai/connectors/connect/vercel) — or import
   the GitHub repo at vercel.com/new in Bos Bao's Chrome (static site, no
   build command, root = repo root), or enable GitHub Pages on main/root.
   Verify HTTP 200 + agent run renders verdicts.
3. **Upload video** docs/poolscout-demo.mp4 to YouTube unlisted
   (channel cryptopely, same route as Radar demo), paste link in form.
4. Submit form before 16 Dec 06:59 WIB from BosBao account (hackathon track,
   no credits needed). Do not post to X.
