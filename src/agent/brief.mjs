// Brief writer — turns one scout run into a short, grounded memo.
// Every number in the brief comes from the run payload; each pool section
// ends with its GeckoTerminal source link so claims can be re-checked.

const usd = (v) => v === null || v === undefined ? 'n/a'
  : v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M`
  : v >= 1_000 ? `$${(v / 1_000).toFixed(1)}K`
  : `$${v.toFixed(0)}`;

const age = (m) => m === null ? 'n/a' : m < 60 ? `${m.toFixed(0)}m` : `${(m / 60).toFixed(1)}h`;

function poolSection({ pool, evaluation }, rank) {
  const lines = [];
  lines.push(`### ${rank}. ${pool.name} — ${evaluation.verdict} (score ${evaluation.score}/100)`);
  lines.push('');
  lines.push(`- DEX: ${pool.dex} · age ${age(pool.ageMinutes)} · liquidity ${usd(pool.liquidityUsd)} · FDV ${usd(pool.fdvUsd)}`);
  lines.push(`- Flow (1h): ${pool.buysH1 ?? '?'} buys / ${pool.sellsH1 ?? '?'} sells · ${pool.uniqueTradersH1 ?? '?'} unique traders · volume ${usd(pool.volumeH1Usd)} · price ${pool.priceChangeH1Pct === null ? 'n/a' : pool.priceChangeH1Pct.toFixed(1) + '%'} (1h)`);
  for (const c of evaluation.checks) {
    lines.push(`- ${c.pass ? '✅' : '❌'} ${c.label} — ${c.detail}`);
  }
  lines.push(`- Mint: \`${pool.mint ?? 'unknown'}\` · Pool: \`${pool.poolAddress ?? 'unknown'}\``);
  if (pool.sourceUrl) lines.push(`- Source: ${pool.sourceUrl}`);
  lines.push('');
  return lines.join('\n');
}

export function renderBrief(run, { topN = 5 } = {}) {
  const date = run.startedAt.slice(0, 10);
  const accepts = run.ranked.filter((e) => e.evaluation.verdict === 'ACCEPT');
  const watches = run.ranked.filter((e) => e.evaluation.verdict === 'WATCH');
  const lines = [];
  lines.push(`# PoolScout Brief — ${date}`);
  lines.push('');
  lines.push(`Autonomous scan at ${run.startedAt} · ${run.totalScanned} new Solana pools checked · ` +
    `**${run.counts.ACCEPT} ACCEPT · ${run.counts.WATCH} WATCH · ${run.counts.REJECT} REJECT**`);
  lines.push('');
  if (accepts.length === 0 && watches.length === 0) {
    lines.push('**Verdict: nothing passed the rules this run.** That is the agent working as ' +
      'designed — most new pools fail on liquidity, live mint/freeze authority, or one-sided flow. ' +
      'The closest misses are listed below so the rejection reasoning stays auditable.');
    lines.push('');
  }
  const featured = [...accepts, ...watches].slice(0, topN);
  if (featured.length) {
    lines.push('## Passed / watching');
    lines.push('');
    featured.forEach((e, i) => lines.push(poolSection(e, i + 1)));
  }
  const misses = run.ranked
    .filter((e) => e.evaluation.verdict === 'REJECT')
    .slice(0, 3);
  if (misses.length) {
    lines.push('## Closest rejects (why they failed)');
    lines.push('');
    misses.forEach((e, i) => lines.push(poolSection(e, i + 1)));
  }
  // Rejection histogram — grounded summary of the whole scan.
  const failCounts = new Map();
  for (const e of run.ranked) {
    for (const c of e.evaluation.checks) {
      if (!c.pass) failCounts.set(c.id, (failCounts.get(c.id) ?? 0) + 1);
    }
  }
  lines.push('## Why pools failed this run');
  lines.push('');
  for (const [id, n] of [...failCounts.entries()].sort((a, b) => b[1] - a[1])) {
    lines.push(`- ${id}: ${n}/${run.totalScanned} pools`);
  }
  lines.push('');
  lines.push('## Provenance');
  lines.push('');
  lines.push(`- Pool data: ${run.source}`);
  lines.push(`- Mint/freeze authorities: ${run.authoritySource}${run.rpcError ? ` (RPC error this run: ${run.rpcError} — authority checks degraded to WATCH, never ACCEPT)` : ''}`);
  lines.push(`- Rules: liquidity ≥ ${usd(run.rules.minLiquidityUsd)}, FDV ${usd(run.rules.minFdvUsd)}–${usd(run.rules.maxFdvUsd)}, ` +
    `age ${run.rules.minAgeMinutes}m–${run.rules.maxAgeHours}h, ≥${run.rules.minBuysH1} buys & ≥${run.rules.minUniqueTradersH1} unique traders (1h), ` +
    `sell ratio ≤ ${run.rules.maxSellRatioH1}, mint+freeze authority must be renounced.`);
  lines.push('- Not financial advice. PoolScout reports rule outcomes on public data; it never trades.');
  lines.push('');
  return lines.join('\n');
}

/** Machine-readable decision log entry for one run. */
export function decisionLog(run) {
  return {
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    source: run.source,
    rpcError: run.rpcError,
    counts: run.counts,
    decisions: run.ranked.map(({ pool, evaluation }) => ({
      name: pool.name,
      mint: pool.mint,
      pool: pool.poolAddress,
      dex: pool.dex,
      verdict: evaluation.verdict,
      score: evaluation.score,
      failedChecks: evaluation.checks.filter((c) => !c.pass)
        .map((c) => ({ id: c.id, detail: c.detail })),
      sourceUrl: pool.sourceUrl,
    })),
  };
}
