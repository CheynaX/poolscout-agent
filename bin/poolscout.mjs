#!/usr/bin/env node
// PoolScout CLI — the autonomous agent loop.
//   node bin/poolscout.mjs run            one scan → briefs/<date>.md + log
//   node bin/poolscout.mjs run --watch 60 repeat every 60 minutes
// In production the loop is driven by GitHub Actions cron (hourly),
// which commits each brief back to the repo — no human in the loop.

import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import { runScout } from '../src/agent/scout.mjs';
import { renderBrief, decisionLog } from '../src/agent/brief.mjs';

const args = process.argv.slice(2);
const watchIdx = args.indexOf('--watch');
const watchMinutes = watchIdx >= 0 ? Number(args[watchIdx + 1] ?? 60) : 0;
const pages = Number(process.env.POOLSCOUT_PAGES ?? 3);

async function once() {
  const run = await runScout({ pages });
  const brief = renderBrief(run);
  await mkdir('briefs', { recursive: true });
  const stamp = run.startedAt.replace(/[:.]/g, '-').slice(0, 19);
  const briefPath = `briefs/${stamp}.md`;
  await writeFile(briefPath, brief);
  await writeFile('briefs/latest.md', brief);
  await appendFile('briefs/decision-log.jsonl',
    JSON.stringify(decisionLog(run)) + '\n');
  console.log(`[${run.startedAt}] scanned ${run.totalScanned} pools → ` +
    `${run.counts.ACCEPT} ACCEPT, ${run.counts.WATCH} WATCH, ${run.counts.REJECT} REJECT`);
  console.log(`brief: ${briefPath}`);
  return run;
}

if (args[0] !== 'run') {
  console.log('Usage: poolscout run [--watch <minutes>]');
  process.exit(args.length ? 1 : 0);
}

await once();
if (watchMinutes > 0) {
  console.log(`watching: next run in ${watchMinutes}m (Ctrl-C to stop)`);
  setInterval(() => once().catch((e) => console.error('run failed:', e.message)),
    watchMinutes * 60_000);
}
