import { RPC_URLS } from '@/apps/assets/lib/config';
import { fetchJson } from '@/apps/assets/lib/http';
import { getSpot } from '@/apps/assets/lib/prices';
import { getSnapshot } from '@/apps/assets/lib/snapshot';
import type { Holding } from '@/apps/assets/lib/types';
import { redisClient } from '@/lib/cache';
import { PANCAKE_MASTERCHEF_V3, PANCAKE_V3_POSITION_MANAGER } from '@/lib/lp';
import { parseReceipt, segmentsOf, summarize, type Coins, type LpEarnings, type LpSample, type LpTx, type RawLog } from '@/lib/lpEarnings';
import { getDailySeries, priceOn } from '@/lib/tax/dailyPrices';
import type { LpEvent } from '@/lib/types';

/** Reads the chain for lpEarnings.ts. Both keys are small and kept forever: receipts never change, samples can't be re-read later. */
const RECEIPTS = 'lp:receipts:v1';
const SAMPLES = 'lp:samples:v1';
/** older positions are not looked up (they only matter for the history table) */
const SINCE = '2025-01-01';
const ID_OF: Record<string, string> = { ETH: 'ethereum', WETH: 'ethereum', BNB: 'binancecoin', WBNB: 'binancecoin', BTCB: 'bitcoin', USDT: 'tether', USDC: 'usd-coin', CAKE: 'pancakeswap-token' };

async function receipts(events: LpEvent[]): Promise<LpTx[]> {
  const r = redisClient();
  const known = ((r ? await r.get<Record<string, LpTx[]>>(RECEIPTS).catch(() => null) : null) ?? {}) as Record<string, LpTx[]>;
  const want = events.filter((e) => e.timestamp >= SINCE);
  let missing = want.filter((e) => !known[e.hash]);
  let fresh = false;
  // most public nodes refuse old receipts, so each one is asked for what the one before didn't give
  for (const url of RPC_URLS.bsc) {
    for (let i = 0; i < missing.length; i += 20) {
      const part = missing.slice(i, i + 20);
      const res = await fetchJson<{ id: number; result?: { logs?: RawLog[] } | null }[]>(url, {
        method: 'POST',
        body: part.map((e, id) => ({ jsonrpc: '2.0', id, method: 'eth_getTransactionReceipt', params: [e.hash] })),
        retries: 0,
        timeoutMs: 15_000,
      }).catch(() => null);
      if (!Array.isArray(res)) break;
      for (const x of res) {
        const e = part[x.id];
        if (!e || !x.result?.logs) continue;
        known[e.hash] = parseReceipt(x.result.logs, new Date(e.timestamp).getTime(), PANCAKE_V3_POSITION_MANAGER, PANCAKE_MASTERCHEF_V3);
        fresh = true;
      }
    }
    missing = missing.filter((e) => !known[e.hash]);
    if (!missing.length) break;
  }
  if (r && fresh) await r.set(RECEIPTS, known).catch(() => undefined);
  if (missing.length) throw new Error(`${missing.length} pool transactions could not be read`);
  return want.flatMap((e) => known[e.hash]!);
}

function waiting(holdings: Holding[], t: number): LpSample[] {
  const coins = (legs: { symbol: string; amount: number }[]): Coins => {
    const o: Coins = {};
    for (const l of legs) {
      const id = ID_OF[l.symbol.toUpperCase()];
      if (id && l.amount > 0) o[id] = (o[id] ?? 0) + l.amount;
    }
    return o;
  };
  return holdings.filter((h) => h.kind === 'lp' && h.lp?.positionId && h.lp.fees).map((h) => ({ id: h.lp!.positionId!, t, fees: coins(h.lp!.fees!), rewards: coins(h.lp!.reward ? [h.lp!.reward] : []) }));
}

const day = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Keeps one row per position per day (the day's latest). Called by /api/lp and by the daily cron. */
async function saveSamples(now: LpSample[]): Promise<LpSample[]> {
  const r = redisClient();
  if (!r) return now;
  const old = (await r.get<LpSample[]>(SAMPLES)) ?? [];
  const rows = [...old.filter((o) => !now.some((n) => n.id === o.id && day(n.t) === day(o.t))), ...now];
  if (now.length) await r.set(SAMPLES, rows);
  return rows;
}

const mainLp = (holdings: Holding[]) => holdings.filter((h) => h.group === 'main' && h.source === 'bsc');

/** The daily cron's part: saves what is waiting today, so later periods are measured and not estimated */
export async function recordLpSample(): Promise<void> {
  const snap = await getSnapshot({ minValueUsd: 0 });
  await saveSamples(waiting(mainLp(snap.holdings), new Date(snap.fetchedAt).getTime()));
}

export async function lpEarnings(holdings: Holding[], events: LpEvent[], fetchedAt: string): Promise<LpEarnings> {
  const t = new Date(fetchedAt).getTime();
  const main = mainLp(holdings);
  const now = waiting(main, t);
  const [txs, samples, spot] = await Promise.all([receipts(events), saveSamples(now), getSpot()]);
  const ids = [...new Set([...txs.flatMap((x) => [...Object.keys(x.collected), ...Object.keys(x.rewards)]), ...samples.flatMap((x) => [...Object.keys(x.fees), ...Object.keys(x.rewards)])])];
  const series = new Map(await Promise.all(ids.map(async (id) => [id, await getDailySeries(id, SINCE)] as const)));
  const spotOf = (id: string) => (spot as Record<string, { usd: number } | undefined>)[id]?.usd || (/tether|usd-coin/.test(id) ? 1 : null);
  const priceAt = (id: string, at: number) => (t - at < 86_400_000 ? spotOf(id) : null) ?? priceOn(series.get(id) ?? new Map(), new Date(at).toISOString()) ?? spotOf(id);
  const waitingUsd = now.reduce((s, x) => s + [...Object.entries(x.fees), ...Object.entries(x.rewards)].reduce((a, [c, v]) => a + v * (priceAt(c, t) ?? 0), 0), 0);
  const value = main.filter((h) => h.kind === 'lp').reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  return summarize(segmentsOf(txs, samples, priceAt), t, value, waitingUsd);
}
