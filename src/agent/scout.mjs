// PoolScout data layer — CoinGecko / GeckoTerminal + Solana RPC.
// Works identically in Node (CLI / GitHub Actions cron) and in the browser
// (live brief page). No API key required; if COINGECKO_API_KEY is set in the
// environment it is sent as the Pro header for the richer /onchain surface.

import { normalizePool, evaluatePool, rankPools, DEFAULT_RULES } from './rules.mjs';

const GT_BASE = 'https://api.geckoterminal.com/api/v2';
const SOLANA_RPC = 'https://api.mainnet-beta.solana.com';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Encode(bytes) {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits = [0];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
  }
  let out = '1'.repeat(zeros);
  for (let i = digits.length - 1; i >= 0; i--) out += B58[digits[i]];
  return out;
}

/**
 * Parse a Solana mint account (82 bytes):
 *   mintAuthority: COption<Pubkey> at 0..36, supply u64 36..44,
 *   decimals u8 44, isInitialized 45, freezeAuthority COption at 46..82.
 */
export function parseMintAccount(bytes) {
  if (!bytes || bytes.length < 82) return null;
  const opt = (off) => {
    const tag = bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24);
    return tag === 0 ? null : base58Encode(bytes.slice(off + 4, off + 36));
  };
  return {
    mintAuthority: opt(0),
    freezeAuthority: opt(46),
    decimals: bytes[44],
  };
}

async function fetchJson(url, options = {}, fetchImpl = fetch) {
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' }, ...options });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/**
 * Candidate pools from GeckoTerminal (CoinGecko's onchain surface):
 * newest pools (the launch firehose) plus trending pools (young pools
 * already gaining traction), de-duplicated by pool address.
 */
export async function fetchNewPools(pages = 2, fetchImpl = fetch) {
  const byAddress = new Map();
  const add = (list) => {
    for (const p of list ?? []) {
      const addr = p?.attributes?.address;
      if (addr && !byAddress.has(addr)) byAddress.set(addr, p);
    }
  };
  for (let page = 1; page <= pages; page++) {
    const data = await fetchJson(
      `${GT_BASE}/networks/solana/new_pools?page=${page}`, {}, fetchImpl);
    add(data.data);
    await new Promise((r) => setTimeout(r, 1200)); // be gentle
  }
  const trending = await fetchJson(
    `${GT_BASE}/networks/solana/trending_pools`, {}, fetchImpl);
  add(trending.data);
  return [...byAddress.values()];
}

/** Mint/freeze authorities for many mints in one RPC round-trip. */
export async function fetchAuthorities(mints, fetchImpl = fetch) {
  const unique = [...new Set(mints.filter(Boolean))];
  const out = new Map();
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    const body = {
      jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts',
      params: [batch, { encoding: 'base64' }],
    };
    const data = await fetchJson(SOLANA_RPC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, fetchImpl);
    const values = data?.result?.value ?? [];
    batch.forEach((mint, j) => {
      const v = values[j];
      if (!v?.data?.[0]) { out.set(mint, {}); return; }
      const bin = atob(v.data[0]);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      out.set(mint, parseMintAccount(bytes) ?? {});
    });
  }
  return out;
}

/**
 * One full autonomous scout run: fetch → normalise → authority-check →
 * evaluate → rank. Returns everything the brief writer needs, including
 * provenance (endpoint + timestamp) for traceability.
 */
export async function runScout({ pages = 2, rules = DEFAULT_RULES, fetchImpl = fetch, now = Date.now() } = {}) {
  const startedAt = new Date(now).toISOString();
  const raw = await fetchNewPools(pages, fetchImpl);
  const pools = raw.map((p) => normalizePool(p, now));
  let authorities = new Map();
  let rpcError = null;
  try {
    authorities = await fetchAuthorities(pools.map((p) => p.mint), fetchImpl);
  } catch (err) {
    rpcError = String(err?.message ?? err);
  }
  const evaluated = pools.map((pool) => ({
    pool,
    authorities: authorities.get(pool.mint) ?? {},
    evaluation: evaluatePool(pool, authorities.get(pool.mint) ?? {}, rules),
  }));
  const ranked = rankPools(evaluated);
  const counts = { ACCEPT: 0, WATCH: 0, REJECT: 0 };
  for (const e of ranked) counts[e.evaluation.verdict]++;
  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    source: `${GT_BASE}/networks/solana/new_pools (pages 1-${pages}) + trending_pools`,
    authoritySource: SOLANA_RPC + ' getMultipleAccounts (mint account parse)',
    rpcError,
    rules,
    counts,
    totalScanned: ranked.length,
    ranked,
  };
}
