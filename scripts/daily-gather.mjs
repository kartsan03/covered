// Daily data gathering while Covered is frozen: rebuilds the sample answers and measures a fresh cohort of wallets,
// writing dated copies outside the repo's tracked data. Run from a checkout with the key in the environment:
//   node --env-file=<key file> scripts/daily-gather.mjs --out <dir> [--budget 1500]
// <dir>/<yyyy-mm-dd>/ gets samples.json, savings.json, cohort.json and raw/cohort-<date>.json (wallet rows; private);
// <dir>/daily.log gets one summary line per run. The checkout's own data/ files are put back as they were.
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildDerived } from './build-derived.mjs';
import { buildCohort } from './build-cohort.mjs';

export function parseDailyArgs(args) {
  const options = { budget: 1500 };
  for (let i = 0; i < args.length; i += 2) {
    if (args[i] === '--out' && args[i + 1]) options.out = resolve(args[i + 1]);
    else if (args[i] === '--budget' && /^[1-9]\d*$/.test(args[i + 1] || '')) options.budget = Number(args[i + 1]);
    else throw new Error('Usage: node scripts/daily-gather.mjs --out <dir> [--budget 1500]');
  }
  if (!options.out) throw new Error('Usage: node scripts/daily-gather.mjs --out <dir> [--budget 1500]');
  return options;
}

export async function gatherDaily({ out, budget = 1500, now = Date.now(), derive = buildDerived, cohort = buildCohort } = {}) {
  const date = new Date(now).toISOString().slice(0, 10);
  const dir = join(out, date);
  await mkdir(dir, { recursive: true });
  const data = fileURLToPath(new URL('../data/', import.meta.url));
  const names = ['samples.json', 'savings.json', 'recheck.json'];
  const originals = await Promise.all(names.map(name => readFile(join(data, name), 'utf8')));
  let derived;
  try {
    derived = await derive();
    for (const name of names) await writeFile(join(dir, name), await readFile(join(data, name), 'utf8'));
  } finally {
    // The checkout keeps the frozen entry's files; the dated folder holds today's.
    await Promise.all(names.map((name, i) => writeFile(join(data, name), originals[i])));
  }
  const { cohort: measured } = await cohort({ wallets: 150, candidates: 1200, seed: `daily-${date}`, outputDir: dir,
    callBudget: Math.max(0, budget - derived.calls), now });
  const ars = derived.samples[0];
  const m = measured._meta, usd = measured.USD;
  const line = [date, new Date(now).toISOString(), `sampleARS=${ars.verdict}:${Math.round(ars.shortBy || 0)}`,
    `drops=${ars.funnel.shortDrops?.length ?? ''}`, `wallets=${m.walletsKept}/${m.candidatesTried}`,
    `usdShort=${usd.walletsShort}/${usd.walletsChecked}(${usd.pctShort}%)`,
    `x2=${usd.sensitivity.find(s => s.holdingsToBill === 2)?.pctShort}%`, `calls=${derived.calls + m.calls}`,
    `budgetStop=${Boolean(m.stoppedForBudget)}`].join(' ');
  await appendFile(join(out, 'daily.log'), line + '\n');
  return { dir, line };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { line } = await gatherDaily(parseDailyArgs(process.argv.slice(2)));
    console.log(line);
  } catch (error) {
    process.stderr.write(`${new Date().toISOString()} daily gather failed: ${String(error?.message || error).slice(0, 200)}\n`);
    process.exitCode = 1;
  }
}
