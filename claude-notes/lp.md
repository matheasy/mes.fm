# lp

- **Earned per month / quarter** (2027-01-01; `mes.fm/lp`, a line on `/strategy` and on the overview's Liquidity card). Code in `crypto/src/`: `lib/lpEarnings.ts` pure, `lib/lpEarningsLive.ts` reads the chain, `components/LpEarned.tsx`. Tests: `node --experimental-strip-types scripts/lp-earnings-tests.ts` in `crypto/` (`--live` also reads the real receipts).
  - Trading fees = what a position collected minus the money it released (`Collect` and `DecreaseLiquidity` events in the receipts); CAKE = the farm's `Harvest` events. In the history table a fee collection still looks like "Removed liquidity".
  - Fees only reach the wallet when collected, months apart, so they are spread evenly between two known moments (marked `~`). Every day's uncollected amounts are saved (`lp:samples:v1`, by /api/lp and the daily cron), so months from January 2027 are measured. Receipts are kept in `lp:receipts:v1`.
  - Old receipts: publicnode refuses them, `bsc-dataseed.binance.org` gives them (up to 20 in a batch).
  - A staked position belongs to the farm, so the `collect` dry run must come from the farm's address. Before this, uncollected fees of staked positions were missing from the value (about $77).
  - A pool with a new coin needs a line in `COIN_IDS` and `ID_OF`. Everything there has 18 decimals.
- **Bitcoin addresses**: the owner's Ledger shows a new address after each receipt. `BTC_ADDRESSES` in `crypto/src/apps/assets/lib/config.ts` and `crypto/src/lib/tax/accounts.ts` lists the ones in use; add new ones to both.
