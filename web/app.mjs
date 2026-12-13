// PoolScout web console — runs the same agent core as the CLI, in-browser,
// on load and then every 10 minutes without human input.
import { runScout } from '../src/agent/scout.mjs';
import { renderBrief } from '../src/agent/brief.mjs';

const $ = (id) => document.getElementById(id);
const RERUN_MS = 10 * 60_000;
let nextRunAt = null;

const usd = (v) => v == null ? 'n/a'
  : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M`
  : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function card({ pool, evaluation }) {
  const checks = evaluation.checks.map((c) =>
    `<li class="${c.pass ? 'ok' : ''}">${c.pass ? '✅' : '❌'} ${esc(c.label)} — ${esc(c.detail)}</li>`).join('');
  return `<div class="card">
    <h3>${esc(pool.name)} — <span class="v-${evaluation.verdict}">${evaluation.verdict}</span>
      <span class="meta">score ${evaluation.score}/100</span></h3>
    <div class="meta">${esc(pool.dex)} · liquidity ${usd(pool.liquidityUsd)} · FDV ${usd(pool.fdvUsd)} ·
      ${pool.buysH1 ?? '?'} buys / ${pool.sellsH1 ?? '?'} sells (1h) ·
      ${pool.uniqueTradersH1 ?? '?'} unique traders · volume ${usd(pool.volumeH1Usd)} (1h)</div>
    <ul class="checks">${checks}</ul>
    <div class="meta">Mint <code>${esc(pool.mint)}</code> ·
      <a href="${esc(pool.sourceUrl)}" target="_blank" rel="noopener">GeckoTerminal source ↗</a></div>
  </div>`;
}

async function run() {
  $('run').disabled = true;
  $('status').textContent = 'agent scanning new + trending Solana pools…';
  try {
    const result = await runScout({ pages: 3 });
    $('c-acc').textContent = result.counts.ACCEPT;
    $('c-watch').textContent = result.counts.WATCH;
    $('c-rej').textContent = result.counts.REJECT;
    $('status').textContent =
      `last run ${result.startedAt} · ${result.totalScanned} pools scanned` +
      (result.rpcError ? ` · RPC degraded: ${result.rpcError}` : '');
    const featured = result.ranked.filter((e) => e.evaluation.verdict !== 'REJECT').slice(0, 5);
    $('featured').innerHTML = featured.length ? featured.map(card).join('')
      : '<p class="meta">Nothing passed this run — the brief below shows the closest misses.</p>';
    $('featured-wrap').hidden = false;
    const misses = result.ranked.filter((e) => e.evaluation.verdict === 'REJECT').slice(0, 3);
    $('misses').innerHTML = misses.map(card).join('');
    $('misses-wrap').hidden = !misses.length;
    $('log').innerHTML = result.ranked.map(({ pool, evaluation }) => `<tr>
      <td>${esc(pool.name)}<br><span class="meta">${esc(pool.dex)}</span></td>
      <td class="v-${evaluation.verdict}">${evaluation.verdict}</td>
      <td>${evaluation.score}</td>
      <td>${evaluation.checks.filter((c) => !c.pass).map((c) => esc(c.id)).join(', ') || '—'}</td>
      <td><a href="${esc(pool.sourceUrl)}" target="_blank" rel="noopener">source ↗</a></td></tr>`).join('');
    $('log-wrap').hidden = false;
    $('brief').textContent = renderBrief(result);
    $('brief-wrap').hidden = false;
  } catch (err) {
    $('status').textContent = `run failed: ${err.message} — will retry on schedule`;
  } finally {
    $('run').disabled = false;
    nextRunAt = Date.now() + RERUN_MS;
  }
}

setInterval(() => {
  if (!nextRunAt) return;
  const left = Math.max(0, nextRunAt - Date.now());
  $('countdown').textContent = `next autonomous run in ${Math.floor(left / 60000)}m ${String(Math.floor(left / 1000) % 60).padStart(2, '0')}s`;
  if (left === 0) { nextRunAt = null; run(); }
}, 1000);

$('run').addEventListener('click', run);
run();
