/**
 * What the liquidity positions earned, per period: trading fees and CAKE farm rewards. Pure (no fetch),
 * tested by scripts/lp-earnings-tests.ts; lpEarningsLive.ts reads the chain for it.
 *
 * Fees are paid into the position bit by bit but only reach the wallet when collected, which can be months
 * later. So each position's total earned (collected + waiting) is known at some moments: when it was opened,
 * at every collection, once a day since 2027-01-01 (saved samples) and now. Between two of those the
 * earnings are spread evenly, and a period that leans on a long gap is marked as an estimate.
 */
export type Coins = Record<string, number>; // CoinGecko id -> amount
export type EarnKind = 'fees' | 'rewards';

/** One position in one transaction, from the receipt */
export interface LpTx {
  id: string;
  t: number;
  opened: boolean;
  /** principal released (it is owed until collected, and is not a fee) */
  released: Coins;
  collected: Coins;
  rewards: Coins;
}

/** What was waiting to be collected at a moment */
export interface LpSample {
  id: string;
  t: number;
  fees: Coins;
  rewards: Coins;
}

export interface Segment {
  kind: EarnKind;
  from: number;
  to: number;
  usd: number;
}

export interface PeriodEarned {
  label: string;
  from: string;
  to: string;
  fees: number;
  rewards: number;
  total: number;
  estimated: boolean;
}

export interface LpEarnings {
  last30: PeriodEarned;
  thisMonth: PeriodEarned;
  lastMonth: PeriodEarned;
  thisQuarter: PeriodEarned;
  lastQuarter: PeriodEarned;
  last12: PeriodEarned;
  /** oldest first, the running month last */
  months: PeriodEarned[];
  /** last 30 days as a yearly % of today's position value */
  yearlyPct: number | null;
  /** fees and rewards not collected yet */
  waitingUsd: number;
}

const DAY = 86_400_000;
const add = (a: Coins, b: Coins, sign = 1): Coins => {
  const o = { ...a };
  for (const [k, v] of Object.entries(b)) o[k] = (o[k] ?? 0) + sign * v;
  return o;
};

/** Earnings between each two known moments, in USD at the later one's price */
export function segmentsOf(txs: LpTx[], samples: LpSample[], priceAt: (coin: string, t: number) => number | null): Segment[] {
  const out: Segment[] = [];
  for (const id of new Set([...txs, ...samples].map((x) => x.id))) {
    const mine = txs.filter((x) => x.id === id).sort((a, b) => a.t - b.t);
    const points: Record<EarnKind, { t: number; total: Coins }[]> = { fees: [], rewards: [] };
    let owed: Coins = {};
    const got: Record<EarnKind, Coins> = { fees: {}, rewards: {} };
    const marks = [...mine.map((x) => ({ t: x.t, tx: x, sample: null })), ...samples.filter((x) => x.id === id).map((x) => ({ t: x.t, tx: null, sample: x }))].sort((a, b) => a.t - b.t);
    for (const m of marks) {
      if (m.tx) {
        owed = add(owed, m.tx.released);
        let paid = false;
        for (const [c, v] of Object.entries(m.tx.collected)) {
          const principal = Math.min(v, owed[c] ?? 0);
          owed[c] = (owed[c] ?? 0) - principal;
          got.fees = add(got.fees, { [c]: v - principal });
          if (v > 0) paid = true;
        }
        if (Object.keys(m.tx.rewards).length) {
          got.rewards = add(got.rewards, m.tx.rewards);
          points.rewards.push({ t: m.t, total: got.rewards });
        }
        if (paid) points.fees.push({ t: m.t, total: got.fees });
        // the first time a position is seen is where its earnings start
        for (const k of ['fees', 'rewards'] as const) if (!points[k].length && m.tx === mine[0]) points[k].push({ t: m.t, total: got[k] });
      } else if (m.sample) {
        points.fees.push({ t: m.t, total: add(got.fees, m.sample.fees) });
        points.rewards.push({ t: m.t, total: add(got.rewards, m.sample.rewards) });
      }
    }
    for (const kind of ['fees', 'rewards'] as const) {
      for (let i = 1; i < points[kind].length; i++) {
        const a = points[kind][i - 1]!;
        const b = points[kind][i]!;
        let usd = 0;
        for (const [c, v] of Object.entries(b.total)) usd += Math.max(0, v - (a.total[c] ?? 0)) * (priceAt(c, b.t) ?? 0);
        if (usd > 0) out.push({ kind, from: a.t, to: b.t, usd });
      }
    }
  }
  return out;
}

/** Earned from `from` up to `to` (ms) */
export function earnedIn(segs: Segment[], from: number, to: number, label = ''): PeriodEarned {
  const sum = { fees: 0, rewards: 0 };
  let estimated = false;
  for (const s of segs) {
    const len = s.to - s.from;
    const part = len <= 0 ? (s.to >= from && s.to < to ? 1 : 0) : Math.max(0, Math.min(to, s.to) - Math.max(from, s.from)) / len;
    if (part <= 0) continue;
    sum[s.kind] += s.usd * part;
    if (part < 0.999 && len > 2 * DAY) estimated = true;
  }
  return { label, from: new Date(from).toISOString(), to: new Date(to).toISOString(), ...sum, total: sum.fees + sum.rewards, estimated };
}

/** The periods the pages show. Months and quarters are UTC, like the daily rows. */
export function summarize(segs: Segment[], now: number, positionUsd: number, waitingUsd: number): LpEarnings {
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const month = (off: number) => Date.UTC(y, m + off, 1);
  const q = m - (m % 3);
  const name = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const quarter = (t: number) => `Q${Math.floor(new Date(t).getUTCMonth() / 3) + 1} ${new Date(t).getUTCFullYear()}`;
  const months: PeriodEarned[] = [];
  for (let i = -12; i <= 0; i++) months.push(earnedIn(segs, month(i), Math.min(now, month(i + 1)), name(month(i))));
  const last30 = earnedIn(segs, now - 30 * DAY, now, 'Last 30 days');
  const qs = Date.UTC(y, q, 1);
  const pqs = Date.UTC(y, q - 3, 1);
  return {
    last30,
    thisMonth: months[12]!,
    lastMonth: months[11]!,
    thisQuarter: earnedIn(segs, qs, now, quarter(qs)),
    lastQuarter: earnedIn(segs, pqs, qs, quarter(pqs)),
    last12: earnedIn(segs, now - 365 * DAY, now, 'Last 12 months'),
    months,
    yearlyPct: positionUsd > 0 ? ((last30.total / 30) * 365 * 100) / positionUsd : null,
    waitingUsd,
  };
}

/* ------------------------------------------------------------------ receipts */

export interface RawLog {
  address: string;
  topics: string[];
  data: string;
}

/** BNB Chain contracts -> CoinGecko ids; a pool with any other coin needs a line here */
export const COIN_IDS: Record<string, string> = {
  '0x2170ed0880ac9a755fd29b2688956bd959f933f8': 'ethereum',
  '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c': 'binancecoin',
  '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c': 'bitcoin',
  '0x55d398326f99059ff775485246999027b3197955': 'tether',
  '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d': 'usd-coin',
};
const CAKE_ID = 'pancakeswap-token';
const SIG = { transfer: '0xddf252ad', increase: '0x3067048b', decrease: '0x26f6a048', collect: '0x40d0efd1', harvest: '0xd25759d8' };

/** What one transaction's receipt says about each position (18-decimal coins, as all of COIN_IDS are on BNB Chain) */
export function parseReceipt(logs: RawLog[], t: number, manager: string, farm: string): LpTx[] {
  const word = (l: RawLog, i: number) => BigInt('0x' + (l.data.slice(2 + i * 64, 66 + i * 64) || '0'));
  const amount = (v: bigint) => Number(v) / 1e18;
  // the events give amounts without naming the coin: the transfer of exactly that amount does
  const coinOf = (v: bigint): string | null => {
    for (const l of logs) if (l.topics[0]?.startsWith(SIG.transfer) && l.topics.length === 3 && l.data.length >= 66 && word(l, 0) === v) {
      const c = COIN_IDS[l.address.toLowerCase()];
      if (c) return c;
    }
    return null;
  };
  const by = new Map<string, LpTx>();
  const of = (id: string) => {
    let x = by.get(id);
    if (!x) by.set(id, (x = { id, t, opened: false, released: {}, collected: {}, rewards: {} }));
    return x;
  };
  // coin of each side: from the collection, and used for the release in the same transaction (its amounts differ by the fees)
  const sides = new Map<string, (string | null)[]>();
  const events = logs.filter((l) => [manager, farm].includes(l.address.toLowerCase()));
  for (const l of events) {
    const sig = l.topics[0]?.slice(0, 10);
    if (sig === SIG.harvest) {
      const v = amount(word(l, 1));
      const x = of(BigInt(l.topics[3]!).toString());
      if (v > 0) x.rewards = add(x.rewards, { [CAKE_ID]: v });
    } else if (sig === SIG.increase || sig === SIG.decrease || sig === SIG.collect) {
      const id = BigInt(l.topics[1]!).toString();
      const x = of(id);
      if (sig === SIG.increase) x.opened = true;
      if (sig === SIG.collect) {
        const c = [word(l, 1), word(l, 2)].map((v) => (v > 0n ? coinOf(v) : null));
        sides.set(id, c);
        c.forEach((coin, i) => coin && (x.collected = add(x.collected, { [coin]: amount(word(l, i + 1)) })));
      }
    }
  }
  for (const l of events) {
    if (l.topics[0]?.slice(0, 10) !== SIG.decrease) continue;
    const id = BigInt(l.topics[1]!).toString();
    (sides.get(id) ?? []).forEach((coin, i) => coin && (of(id).released = add(of(id).released, { [coin]: amount(word(l, i + 1)) })));
  }
  return [...by.values()];
}
