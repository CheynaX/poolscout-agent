import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePool, evaluatePool, rankPools } from '../src/agent/rules.mjs';
import { parseMintAccount, base58Encode, runScout } from '../src/agent/scout.mjs';
import { renderBrief, decisionLog } from '../src/agent/brief.mjs';

const NOW = Date.parse('2026-12-13T02:00:00Z');
const rawPool = (over = {}) => ({
  attributes: {
    address: 'PoolAddr1111111111111111111111111111111111',
    name: 'TEST / SOL',
    pool_created_at: '2026-12-13T00:30:00Z',
    base_token_price_usd: '0.001',
    fdv_usd: '250000',
    reserve_in_usd: '40000',
    volume_usd: { h1: '9000', h24: '30000' },
    transactions: { h1: { buys: 40, sells: 15, unique_traders: 30 } },
    price_change_percentage: { h1: '12.5' },
    ...over,
  },
  relationships: {
    base_token: { data: { id: 'solana_MintAddr111111111111111111111111111111111' } },
    dex: { data: { id: 'raydium' } },
  },
});
const renounced = { mintAuthority: null, freezeAuthority: null };

test('normalizePool extracts mint, age, numbers', () => {
  const p = normalizePool(rawPool(), NOW);
  assert.equal(p.mint, 'MintAddr111111111111111111111111111111111');
  assert.equal(p.ageMinutes, 90);
  assert.equal(p.liquidityUsd, 40000);
  assert.match(p.sourceUrl, /geckoterminal\.com\/solana\/pools\//);
});

test('healthy pool with renounced authorities → ACCEPT', () => {
  const e = evaluatePool(normalizePool(rawPool(), NOW), renounced);
  assert.equal(e.verdict, 'ACCEPT');
  assert.equal(e.score, 100);
});

test('live mint authority → REJECT with reason', () => {
  const e = evaluatePool(normalizePool(rawPool(), NOW),
    { mintAuthority: 'SomeAuthority111', freezeAuthority: null });
  assert.equal(e.verdict, 'REJECT');
  assert.ok(e.hardFails.some((c) => c.id === 'mint-authority'));
});

test('unchecked authorities degrade to WATCH, never ACCEPT', () => {
  const e = evaluatePool(normalizePool(rawPool(), NOW), {});
  assert.equal(e.verdict, 'WATCH');
});

test('thin liquidity + one-sided flow → REJECT', () => {
  const p = normalizePool(rawPool({
    reserve_in_usd: '800',
    transactions: { h1: { buys: 2, sells: 30, unique_traders: 3 } },
  }), NOW);
  const e = evaluatePool(p, renounced);
  assert.equal(e.verdict, 'REJECT');
  assert.ok(e.hardFails.length >= 3);
});

test('parseMintAccount reads COption authorities', () => {
  const bytes = new Uint8Array(82);
  bytes[44] = 6; // decimals
  // mint authority present: tag=1 + 32 bytes of 0x01
  bytes[0] = 1; bytes.fill(1, 4, 36);
  const parsed = parseMintAccount(bytes);
  assert.equal(parsed.decimals, 6);
  assert.equal(parsed.freezeAuthority, null);
  assert.equal(parsed.mintAuthority, base58Encode(new Uint8Array(32).fill(1)));
  const none = parseMintAccount(new Uint8Array(82));
  assert.equal(none.mintAuthority, null);
});

test('rankPools puts ACCEPT first', () => {
  const mk = (verdict, score, liq) => ({
    pool: { liquidityUsd: liq }, evaluation: { verdict, score },
  });
  const ranked = rankPools([mk('REJECT', 90, 1), mk('ACCEPT', 100, 1), mk('WATCH', 80, 1)]);
  assert.deepEqual(ranked.map((r) => r.evaluation.verdict), ['ACCEPT', 'WATCH', 'REJECT']);
});

test('runScout end-to-end with mocked fetch → grounded brief + log', async () => {
  const mintBytes = Buffer.from(new Uint8Array(82)).toString('base64');
  const fetchImpl = async (url) => ({
    ok: true,
    json: async () => String(url).includes('pools')
      ? { data: [rawPool(), rawPool({ reserve_in_usd: '10', name: 'JUNK / SOL', address: 'JunkPool11111111111111111111111111111111111' })] }
      : { result: { value: [{ data: [mintBytes, 'base64'] }] } },
  });
  const run = await runScout({ pages: 1, fetchImpl, now: NOW });
  assert.equal(run.totalScanned, 2);
  assert.equal(run.counts.ACCEPT, 1);
  const brief = renderBrief(run);
  assert.match(brief, /PoolScout Brief/);
  assert.match(brief, /1 ACCEPT/);
  assert.match(brief, /geckoterminal\.com\/solana\/pools\//);
  assert.match(brief, /Provenance/);
  const log = decisionLog(run);
  assert.equal(log.decisions.length, 2);
  assert.equal(log.decisions[0].verdict, 'ACCEPT');
});

test('RPC failure degrades authority checks, run still completes', async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes('pools')) {
      return { ok: true, json: async () => ({ data: [rawPool()] }) };
    }
    throw new Error('rpc down');
  };
  const run = await runScout({ pages: 1, fetchImpl, now: NOW });
  assert.equal(run.counts.WATCH, 1);
  assert.match(run.rpcError, /rpc down/);
});
