/* node --experimental-strip-types scripts/lp-earnings-tests.ts [--live] : --live also reads the real receipts from BNB Chain */
// @ts-ignore node needs the .ts ending, tsc does not allow it
import { earnedIn, parseReceipt, segmentsOf, summarize, type LpTx } from '../src/lib/lpEarnings.ts';

let ok = 0;
let bad = 0;
const near = (name: string, a: number | null | undefined, b: number, tol = 1e-9) => {
  if (a != null && Math.abs(a - b) <= tol) ok++;
  else {
    bad++;
    console.log('FAIL', name, a, 'expected', b);
  }
};
const D = 86_400_000;
const T = Date.UTC(2026, 9, 1);
const tx = (o: Partial<LpTx>): LpTx => ({ id: '1', t: T, opened: false, released: {}, collected: {}, rewards: {}, ...o });
const one = () => 1;

const a = segmentsOf([tx({ opened: true }), tx({ t: T + 10 * D, collected: { eth: 10 }, rewards: { cake: 5 } })], [], one);
near('fees over ten days', earnedIn(a, T, T + 10 * D).fees, 10);
near('rewards too', earnedIn(a, T, T + 10 * D).rewards, 5);
near('half the time, half the fees', earnedIn(a, T, T + 5 * D).fees, 5);
near('a split gap is an estimate', earnedIn(a, T, T + 5 * D).estimated ? 1 : 0, 1);
near('a whole one is not', earnedIn(a, T, T + 10 * D).estimated ? 1 : 0, 0);
near('nothing before it opened', earnedIn(a, T - 9 * D, T).total, 0);

const b = segmentsOf([tx({ opened: true }), tx({ t: T + 10 * D, released: { eth: 100 }, collected: { eth: 101 } })], [], one);
near('the money put in is not a fee', earnedIn(b, T, T + 11 * D).fees, 1);
const c = segmentsOf([tx({ opened: true }), tx({ t: T + 5 * D, released: { eth: 100 } }), tx({ t: T + 6 * D, collected: { eth: 102 } })], [], one);
near('released and collected apart', earnedIn(c, T, T + 11 * D).fees, 2);

const s = segmentsOf([tx({ opened: true }), tx({ t: T + 10 * D, collected: { eth: 10 } })], [{ id: '1', t: T + 9 * D, fees: { eth: 1 }, rewards: {} }, { id: '1', t: T + 12 * D, fees: { eth: 3 }, rewards: {} }], one);
near('a daily sample places the earnings', earnedIn(s, T + 9 * D, T + 10 * D).fees, 9);
near('waiting fees count after a collection', earnedIn(s, T + 10 * D, T + 12 * D).fees, 3);
const two = segmentsOf([tx({ opened: true }), tx({ id: '2', opened: true }), tx({ t: T + D, collected: { eth: 1 } }), tx({ id: '2', t: T + D, collected: { eth: 2 } })], [], one);
near('two positions', earnedIn(two, T, T + D).fees, 3);

const now = Date.UTC(2027, 0, 1, 12);
const sum = summarize(a, now, 1000, 7);
near('thirteen months', sum.months.length, 13);
near('last quarter', sum.lastQuarter.fees, 10);
near('last month', sum.lastMonth.total, 0);
near('labels', sum.lastMonth.label === 'Dec 2026' && sum.lastQuarter.label === 'Q4 2026' ? 1 : 0, 1);

if (process.argv.includes('--live')) {
  const M = '0x46a15b0b27311cedf172ab29e4f4766fbe7f4364';
  const F = '0x556b9306565093c855aea9ae92a594704c2cd59e';
  const W = '0xe6c0634d02ae5f136500ac9428ed5d9576695ef9';
  const H = ['2ed577661c49936f186f43a4c3a7641d85d1ac2d53e2485daeac09ba0ac894c2', '3c5093a43736aa693cd7426711cccf361bbb887fc327c87c6af9217ce8dec935', 'b774ae413faa09be1b4a1b4117342917ad05115b5b760fd781d38d5b32da44f9', 'c241eec0814db9d31c8e47eb70677bafbbe613a5d3aaefa657b20eeb8488446c', '028bbf879fa1728ceb98933d9230ac176e1d323279a2c4b426ba207e49dbe138', '4860aa39f97e3000448af7de9bfa038535eeb4962e5c2d25baa0512496454be5', '1684a79e0c728b8b6838156cace0b241ee3f3fe1460845776c1438305bac3a9d'];
  const rpc = async (calls: [string, unknown[]][]) => ((await (await fetch('https://bsc-dataseed.binance.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params }))) })).json()) as { id: number; result: any }[]).sort((x, y) => x.id - y.id).map((x) => x.result);
  const pad = (x: string) => x.replace('0x', '').padStart(64, '0');
  const id = pad((6913600).toString(16));
  const max = pad((2n ** 128n - 1n).toString(16));
  const rc = await rpc(H.map((h) => ['eth_getTransactionReceipt', ['0x' + h]]));
  const bl = await rpc([...rc.map((r): [string, unknown[]] => ['eth_getBlockByNumber', [r.blockNumber, false]]), ['eth_call', [{ from: F, to: M, data: '0xfc6f7865' + id + pad(W) + max + max }, 'latest']], ['eth_call', [{ to: F, data: '0xce5f39c6' + id }, 'latest']]]);
  const w = (h: string, i: number) => Number(BigInt('0x' + h.slice(2 + i * 64, 66 + i * 64))) / 1e18;
  const txs = rc.flatMap((r, i) => parseReceipt(r.logs, parseInt(bl[i].timestamp, 16) * 1000, M, F));
  const px: Record<string, number> = { ethereum: 1600, binancecoin: 463, 'pancakeswap-token': 1.47 };
  const t = Date.now();
  const waiting = { id: '6913600', t, fees: { ethereum: w(bl[7], 0), binancecoin: w(bl[7], 1) }, rewards: { 'pancakeswap-token': w(bl[8], 0) } };
  const segs = segmentsOf(txs, [waiting], (k) => px[k] ?? null);
  const r = summarize(segs, t, 2998, 0);
  for (const p of [r.last30, r.lastMonth, r.lastQuarter, ...r.months.slice(-8)]) console.log(p.label.padEnd(15), p.fees.toFixed(2), p.rewards.toFixed(2), p.total.toFixed(2), p.estimated ? 'estimate' : '');
  console.log('yearly', r.yearlyPct?.toFixed(1), '(all at one price: ETH 1600, BNB 463, CAKE 1.47)');
  // collected by hand from the explorer events: two fee-only collections, plus the dust of two withdrawals
  near('ETH fees collected', txs.reduce((x, y) => x + (y.collected.ethereum ?? 0) - (y.released.ethereum ?? 0), 0), 0.007667948 + 0.018259923, 1e-6);
}
console.log(`${ok} passed, ${bad} failed`);
if (bad) process.exit(1);
