/* node --experimental-strip-types scripts/strategy-tests.ts : HBD / SWAP.BTC values and the quarter's "just holding" */
// @ts-ignore node needs the .ts ending, tsc does not allow it
import { hbdValue, SWAP_BTC_BACKING } from '../src/apps/assets/lib/pegs.ts';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';

let ok = 0;
let bad = 0;
const near = (name: string, a: number | null | undefined, b: number, tol = 1e-9) => {
  if (a != null && Math.abs(a - b) <= tol) ok++;
  else {
    bad++;
    console.log('FAIL', name, a, 'expected', b);
  }
};
const feed = (base: string, quote: string, m: string) => ({ current_median_history: { base, quote }, market_median_history: { base: m, quote: '1.000 HIVE' } });

// HBD, real feed of 2027-01-01 (debt limit active) and a normal day
const lim = feed('585870081.230 HBD', '18412945918.140 HIVE', '0.028 HBD');
near('limit active', hbdValue(0.02821539, lim)?.usd, 0.88676, 1e-4);
near('back to $1 once HIVE is high enough', hbdValue(0.05, lim)?.usd, 1);
near('normal day is $1 even if HIVE just dipped', hbdValue(0.2, feed('0.250 HBD', '1.000 HIVE', '0.250 HBD'))?.usd, 1);
near('bad answer is not used', hbdValue(0.03, feed('x', 'y', 'z')) === null ? 1 : 0, 1);
near('no HIVE price while limited is not used', hbdValue(0, lim) === null ? 1 : 0, 1);
near('SWAP.BTC backing', SWAP_BTC_BACKING, 0.2245, 1e-4);

// bands.ts imports model without an ending, which plain node can't follow: test a copy with it added
const tmp = new URL('../src/lib/strategy/.bands-test.ts', import.meta.url);
writeFileSync(tmp, readFileSync(new URL('../src/lib/strategy/bands.ts', import.meta.url), 'utf8').replace(/from '\.\/model'/, "from './model.ts'"));
try {
  const { growthOf, review, startRow } = await import(tmp.href);
  const px: Record<string, Record<string, number>> = { A: { s: 2, e: 1 }, B: { s: 1, e: 2 } };
  const at = (k: string, d: string) => px[k]?.[d] ?? null;
  near('one coin', growthOf([{ key: 'A', valueUsd: 50 }], 's', 'e', at), 0.5);
  near('100 + 100 became 50 + 200', growthOf([{ key: 'A', valueUsd: 50 }, { key: 'B', valueUsd: 200 }], 's', 'e', at), 1.25);
  near('unpriced coins are left out', growthOf([{ key: 'A', valueUsd: 50 }, { key: 'Z', valueUsd: 999 }], 's', 'e', at), 0.5);
  near('none priced', growthOf([{ key: 'Z', valueUsd: 9 }], 's', 'e', at) === null ? 1 : 0, 1);
  const r = (d: string, v: number) => ({ d, cash: v, lp: v, tokens: v, sov: v });
  const rows = [r('2026-07-31', 300), r('2026-11-20', 200), r('2027-01-01', 100)];
  near('start row is Nov 20, not July', startRow(rows, '2026-10-02')?.cash, 200);
  const g = { cash: 1, lp: 0.5, tokens: 0.5, sov: 0.5 };
  near('holding uses that row', review(rows, '2026-10-02', [], { cash: 15, lp: 15, tokens: 15, sov: 55 }, g)?.holdTotal, 500);
} finally {
  rmSync(tmp, { force: true });
}
console.log(`${ok} passed, ${bad} failed`);
if (bad) process.exit(1);
