/**
 * What the Hive pegs are really worth. Pure (no fetch), tested by scripts/strategy-tests.ts.
 *
 * HBD: the chain converts 1 HBD into $1 of HIVE, except while HBD's debt is at its limit (30 % of Hive's value).
 * Then the chain's own HIVE price (`current_median_history`) is held ABOVE the market's
 * (`market_median_history`), so 1 HBD converts to fewer HIVE and is worth less than $1. CoinGecko's HBD
 * price is not used: HBD barely trades and that price can be weeks old ($0.73 on 2027-01-01, really $0.89).
 *
 * SWAP.BTC: Hive Engine was hacked on 2026-12-10 and its bridges closed for good. Holders get a share of what is left.
 */
export interface FeedHistory {
  current_median_history: { base: string; quote: string };
  market_median_history: { base: string; quote: string };
}

const priceOf = (p: { base: string; quote: string } | undefined): number => {
  const v = Number.parseFloat(p?.base ?? '') / Number.parseFloat(p?.quote ?? '');
  return Number.isFinite(v) && v > 0 ? v : 0;
};

/** USD value of 1 HBD by the chain's conversion rule, or null when the answer can't be used */
export function hbdValue(hiveUsd: number, feed: FeedHistory): { usd: number; limited: boolean } | null {
  const chain = priceOf(feed.current_median_history);
  const market = priceOf(feed.market_median_history);
  if (!chain || !market) return null;
  // the two are the same price unless the debt limit holds the chain's one up (0.1 % = rounding)
  if (chain <= market * 1.001) return { usd: 1, limited: false };
  if (!(hiveUsd > 0)) return null;
  return { usd: Math.min(1, hiveUsd / chain), limited: true };
}

/**
 * Bitcoin left per SWAP.BTC: 1.1098 BTC for 4.9436 claimed (Hive Engine's reserve report, 2026-12-31).
 * Change it here when they publish the final payout rate; remove SWAP.BTC once it is paid out.
 */
export const SWAP_BTC_BACKING = 1.1098 / 4.9436;
