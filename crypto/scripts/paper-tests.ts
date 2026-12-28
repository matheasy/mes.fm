/* node --experimental-strip-types scripts/paper-tests.ts */
// @ts-ignore node needs the .ts ending, tsc does not allow it
import { normalizePaper, PAPER_COST, scorePaper, totalsPaper, type PaperIdea } from '../src/lib/strategy/paper.ts';

let ok = 0;
let bad = 0;
const is = (name: string, a: unknown, b: unknown) => {
  const same = typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : JSON.stringify(a) === JSON.stringify(b);
  if (same) ok++;
  else {
    bad++;
    console.log('FAIL', name, a, 'expected', b);
  }
};
const days = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05'];
const prices = { BTC: [100, 101, 102, 103, 110], XRP: [null, 2, 2.2, 1.6, 3], HIVE: [1, 1, 1, 1, 1] };
const idea = (o: Partial<PaperIdea>): PaperIdea => ({ id: 'a', date: '2026-01-01', coin: 'XRP', side: 'up', usd: 100, why: '', ...o });
const run = (o: Partial<PaperIdea>) => scorePaper(idea(o), days, prices);

is('starts at the first day with a price', run({}).from, 2);
is('open to the last day', [run({}).state, run({}).toDay], ['open', '2026-01-05']);
is('result after cost', run({}).pct, 0.5 - PAPER_COST);
is('bitcoin over the same days', run({}).btcPct, 110 / 101 - 1 - PAPER_COST);
is('target first', [run({ target: 10, stop: 10 }).end, run({ target: 9, stop: 10 }).toDay], ['target', '2026-01-03']);
is('stop', [run({ target: 40, stop: 15 }).end, run({ target: 40, stop: 15 }).toDay], ['stop', '2026-01-04']);
is('time', [run({ days: 2 }).end, run({ days: 2 }).heldDays], ['time', 2]);
is('closed by hand', [run({ closed: '2026-01-03' }).end, run({ closed: '2026-01-03' }).to], ['hand', 2.2]);
is('closed on the last day', run({ closed: '2026-01-05' }).state, 'done');
is('down wins on a fall', run({ side: 'down', closed: '2026-01-04' }).pct, 0.2 - PAPER_COST);
is('down never loses more than all', scorePaper(idea({ side: 'down' }), days, { ...prices, XRP: [1, 1, 1, 1, 9] }).pct, -1);
is('future day waits', run({ date: '2026-02-01' }).state, 'waiting');
is('unknown prices wait', scorePaper(idea({ coin: 'LEO' }), days, prices).state, 'waiting');
is('cleaning', normalizePaper([{ id: 'x', date: '2026-01-01', coin: 'DOGE', usd: 5 }, { id: 'y', date: 'soon', coin: 'BTC', usd: 5 }, { id: 'z', date: '2026-01-01', coin: 'BTC', usd: '50', side: 'q', target: '', stop: 500, closed: '2025-01-01' }, { id: 'z', date: '2026-01-01', coin: 'BTC', usd: 5 }, null]).map((x) => [x.id, x.usd, x.side, x.target, x.stop, x.closed]), [['z', 50, 'up', undefined, undefined, undefined]]);
const rows = [idea({ closed: '2026-01-03' }), idea({ coin: 'HIVE', closed: '2026-01-05' }), idea({})].map((x) => ({ idea: x, score: scorePaper(x, days, prices) }));
const t = totalsPaper(rows);
is('totals count finished only', [t.done, t.wins, t.beatBtc], [2, 1, 1]);
is('small samples say so', /mostly luck/.test(t.verdict), true);
console.log(`${ok} ok, ${bad} failed`);
if (bad) process.exit(1);
