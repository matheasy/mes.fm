/**
 * Pretend-money test log on mes.fm/strategy: an idea is written down with its reason and its exit rules
 * BEFORE the result is known, then scored with the page's own daily prices against simply holding Bitcoin
 * with the same amount. No real orders, no connection to any exchange. Pure functions, tests in
 * scripts/paper-tests.ts.
 */
export const PAPER_COINS = ['BTC', 'XRP', 'HIVE', 'ETH', 'BNB', 'LEO'] as const;
export type PaperCoin = (typeof PAPER_COINS)[number];

export interface PaperIdea {
  id: string;
  /** day it was written down; the first price used is this day's */
  date: string;
  coin: PaperCoin;
  side: 'up' | 'down';
  /** pretend dollars */
  usd: number;
  why: string;
  /** exit rules, percent from the first price: take the win at +target, give up at -stop, or after `days` */
  target?: number;
  stop?: number;
  days?: number;
  /** closed by hand on this day */
  closed?: string;
  learned?: string;
}

export interface PaperScore {
  state: 'waiting' | 'open' | 'done';
  end?: 'target' | 'stop' | 'time' | 'hand';
  from: number | null;
  to: number | null;
  toDay: string | null;
  heldDays: number;
  /** result after the cost, as a fraction of the pretend dollars and in dollars */
  pct: number;
  usd: number;
  /** Bitcoin held over the same days with the same cost */
  btcPct: number | null;
}

/** one buy and one sell at 0.3 % each: fee plus the gap between the prices */
export const PAPER_COST = 0.006;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const within = (v: unknown, lo: number, hi: number) => {
  const n = Number(v);
  return v !== '' && v != null && Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
};

export function normalizePaper(raw: unknown): PaperIdea[] {
  const out: PaperIdea[] = [];
  const seen = new Set<string>();
  for (const x of Array.isArray(raw) ? raw : []) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const id = text(o.id, 40).replace(/[^\w-]/g, '');
    const date = text(o.date, 10);
    const coin = PAPER_COINS.find((c) => c === o.coin);
    const usd = within(o.usd, 1, 1e7);
    if (!id || seen.has(id) || !DAY.test(date) || !coin || usd == null) continue;
    seen.add(id);
    const closed = text(o.closed, 10);
    out.push({
      id,
      date,
      coin,
      side: o.side === 'down' ? 'down' : 'up',
      usd,
      why: text(o.why, 600),
      target: within(o.target, 0.1, 10000),
      stop: within(o.stop, 0.1, 100),
      days: within(o.days, 1, 3650),
      closed: DAY.test(closed) && closed >= date ? closed : undefined,
      learned: text(o.learned, 600) || undefined,
    });
    if (out.length >= 300) break;
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Walks the daily prices from the idea's day. One price a day, so a target touched within a day is not seen. */
export function scorePaper(x: PaperIdea, days: string[], prices: Record<string, (number | null)[]>): PaperScore {
  const none: PaperScore = { state: 'waiting', from: null, to: null, toDay: null, heldDays: 0, pct: 0, usd: 0, btcPct: null };
  const p = prices[x.coin] ?? [];
  let i0 = days.findIndex((d) => d >= x.date);
  while (i0 >= 0 && i0 < days.length && p[i0] == null) i0++;
  if (i0 < 0 || i0 >= days.length) return none;
  const from = p[i0]!;
  const move = (v: number) => (x.side === 'up' ? v / from - 1 : 1 - v / from);
  let last = i0;
  let end: PaperScore['end'];
  for (let i = i0; i < days.length; i++) {
    if (x.closed && days[i]! > x.closed) {
      end = 'hand';
      break;
    }
    if (p[i] == null) continue;
    last = i;
    if (i === i0) continue;
    const m = move(p[i]!) * 100;
    if (x.stop != null && m <= -x.stop) end = 'stop';
    else if (x.target != null && m >= x.target) end = 'target';
    else if (x.days != null && daysBetween(days[i0]!, days[i]!) >= x.days) end = 'time';
    if (end) break;
  }
  if (!end && x.closed && x.closed <= days[days.length - 1]!) end = 'hand';
  // a bet on a fall can't lose more than what was put in
  const pct = Math.max(-1, move(p[last]!) - PAPER_COST);
  const b0 = prices.BTC?.[i0];
  const b1 = prices.BTC?.[last];
  return {
    state: end ? 'done' : 'open',
    end,
    from,
    to: p[last]!,
    toDay: days[last]!,
    heldDays: daysBetween(days[i0]!, days[last]!),
    pct,
    usd: pct * x.usd,
    btcPct: b0 && b1 ? b1 / b0 - 1 - PAPER_COST : null,
  };
}

export interface PaperTotals {
  done: number;
  wins: number;
  beatBtc: number;
  usd: number;
  btcUsd: number;
  verdict: string;
}

/** Finished ideas only: open ones can still go either way */
export function totalsPaper(rows: { idea: PaperIdea; score: PaperScore }[]): PaperTotals {
  const d = rows.filter((r) => r.score.state === 'done');
  const wins = d.filter((r) => r.score.usd > 0).length;
  const beatBtc = d.filter((r) => r.score.btcPct != null && r.score.pct > r.score.btcPct).length;
  const usd = d.reduce((s, r) => s + r.score.usd, 0);
  const btcUsd = d.reduce((s, r) => s + (r.score.btcPct ?? 0) * r.idea.usd, 0);
  const verdict =
    d.length < 20
      ? `${d.length} finished. Under 20 it is mostly luck, so keep testing.`
      : usd <= 0
        ? 'These ideas lost pretend money.'
        : usd <= btcUsd
          ? 'These ideas made pretend money, but holding Bitcoin did as well or better.'
          : 'Ahead of holding Bitcoin so far. A good run can still be luck, or one lucky idea: look at the list.';
  return { done: d.length, wins, beatBtc, usd, btcUsd, verdict };
}
