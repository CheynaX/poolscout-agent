// PoolScout rules engine — pure, deterministic, fully unit-tested.
// Every verdict carries the exact numbers that produced it, so a brief
// reader can trace each claim back to the source payload.

export const DEFAULT_RULES = {
  minLiquidityUsd: 5_000,      // reserve_in_usd floor
  minFdvUsd: 10_000,
  maxFdvUsd: 5_000_000,        // long-tail only; above this it is not "new"
  minAgeMinutes: 2,           // let the first sniper wave pass
  maxAgeHours: 48,
  minBuysH1: 5,
  minUniqueTradersH1: 5,
  maxSellRatioH1: 0.75,       // sells / (buys + sells)
  minVolumeH1Usd: 500,
  rejectMintAuthority: true,   // supply can be inflated after you buy
  rejectFreezeAuthority: true, // your tokens can be frozen in your wallet
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Normalise one GeckoTerminal pool object into the agent's pool record. */
export function normalizePool(raw, now = Date.now()) {
  const a = raw?.attributes ?? {};
  const rel = raw?.relationships ?? {};
  const mint = (rel.base_token?.data?.id ?? '').replace(/^solana_/, '') || null;
  const createdAt = a.pool_created_at ? Date.parse(a.pool_created_at) : null;
  const h1 = a.transactions?.h1 ?? {};
  return {
    poolAddress: a.address ?? null,
    name: a.name ?? 'unknown',
    mint,
    dex: rel.dex?.data?.id ?? 'unknown',
    createdAt: a.pool_created_at ?? null,
    ageMinutes: createdAt ? Math.max(0, (now - createdAt) / 60_000) : null,
    priceUsd: num(a.base_token_price_usd),
    fdvUsd: num(a.fdv_usd),
    liquidityUsd: num(a.reserve_in_usd),
    volumeH1Usd: num(a.volume_usd?.h1),
    volumeH24Usd: num(a.volume_usd?.h24),
    buysH1: h1.buys ?? null,
    sellsH1: h1.sells ?? null,
    uniqueTradersH1: h1.unique_traders ?? null,
    priceChangeH1Pct: num(a.price_change_percentage?.h1),
    sourceUrl: a.address
      ? `https://www.geckoterminal.com/solana/pools/${a.address}`
      : null,
  };
}

/**
 * Evaluate one pool against the rules.
 * @param pool normalised pool (see normalizePool)
 * @param authorities { mintAuthority: string|null|undefined,
 *                      freezeAuthority: string|null|undefined }
 *        undefined = not checked (RPC unavailable) — never treated as safe.
 * @returns { verdict: 'ACCEPT'|'WATCH'|'REJECT', score, checks: [...] }
 */
export function evaluatePool(pool, authorities = {}, rules = DEFAULT_RULES) {
  const checks = [];
  const add = (id, label, pass, detail, hard = true) =>
    checks.push({ id, label, pass, detail, hard });

  const liq = pool.liquidityUsd;
  add('liquidity', `Liquidity ≥ $${rules.minLiquidityUsd.toLocaleString()}`,
    liq !== null && liq >= rules.minLiquidityUsd,
    liq === null ? 'reserve_in_usd missing' : `reserve $${liq.toFixed(0)}`);

  const fdv = pool.fdvUsd;
  add('fdv-band', `FDV $${rules.minFdvUsd.toLocaleString()}–$${rules.maxFdvUsd.toLocaleString()}`,
    fdv !== null && fdv >= rules.minFdvUsd && fdv <= rules.maxFdvUsd,
    fdv === null ? 'fdv_usd missing' : `FDV $${fdv.toFixed(0)}`);

  const age = pool.ageMinutes;
  add('age', `Age ${rules.minAgeMinutes}m–${rules.maxAgeHours}h`,
    age !== null && age >= rules.minAgeMinutes && age <= rules.maxAgeHours * 60,
    age === null ? 'pool_created_at missing'
      : age < 60 ? `${age.toFixed(0)}m old` : `${(age / 60).toFixed(1)}h old`);

  add('buys', `≥ ${rules.minBuysH1} buys in last hour`,
    pool.buysH1 !== null && pool.buysH1 >= rules.minBuysH1,
    `${pool.buysH1 ?? '?'} buys / ${pool.sellsH1 ?? '?'} sells (1h)`);

  add('traders', `≥ ${rules.minUniqueTradersH1} unique traders (1h)`,
    pool.uniqueTradersH1 !== null && pool.uniqueTradersH1 >= rules.minUniqueTradersH1,
    `${pool.uniqueTradersH1 ?? '?'} unique traders`);

  const total = (pool.buysH1 ?? 0) + (pool.sellsH1 ?? 0);
  const sellRatio = total > 0 ? (pool.sellsH1 ?? 0) / total : null;
  add('sell-pressure', `Sell ratio ≤ ${rules.maxSellRatioH1}`,
    sellRatio !== null && sellRatio <= rules.maxSellRatioH1,
    sellRatio === null ? 'no trades in last hour' : `sell ratio ${sellRatio.toFixed(2)}`);

  add('volume', `1h volume ≥ $${rules.minVolumeH1Usd}`,
    pool.volumeH1Usd !== null && pool.volumeH1Usd >= rules.minVolumeH1Usd,
    pool.volumeH1Usd === null ? 'volume missing' : `$${pool.volumeH1Usd.toFixed(0)} in 1h`);

  // Authority checks: undefined (unchecked) is a soft fail → WATCH, never ACCEPT.
  const authCheck = (id, label, value, reject) => {
    if (!reject) return;
    if (value === undefined) {
      add(id, label, false, 'not checked (RPC unavailable)', false);
    } else {
      add(id, label, value === null,
        value === null ? 'renounced (null on-chain)' : `live: ${value}`);
    }
  };
  authCheck('mint-authority', 'Mint authority renounced',
    authorities.mintAuthority, rules.rejectMintAuthority);
  authCheck('freeze-authority', 'Freeze authority renounced',
    authorities.freezeAuthority, rules.rejectFreezeAuthority);

  const hardFails = checks.filter((c) => c.hard && !c.pass);
  const softFails = checks.filter((c) => !c.hard && !c.pass);
  const passed = checks.filter((c) => c.pass).length;
  const score = Math.round((passed / checks.length) * 100);
  const verdict = hardFails.length ? 'REJECT' : softFails.length ? 'WATCH' : 'ACCEPT';
  return { verdict, score, checks, hardFails, softFails };
}

/** Rank evaluated pools: ACCEPT first, then WATCH, by score then liquidity. */
export function rankPools(evaluated) {
  const order = { ACCEPT: 0, WATCH: 1, REJECT: 2 };
  return [...evaluated].sort((x, y) =>
    order[x.evaluation.verdict] - order[y.evaluation.verdict] ||
    y.evaluation.score - x.evaluation.score ||
    (y.pool.liquidityUsd ?? 0) - (x.pool.liquidityUsd ?? 0));
}
