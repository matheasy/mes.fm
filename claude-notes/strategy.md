# strategy

- **Pretend-money tests** (2026-12-28, /edits 0625ff242e37; `mes.fm/strategy`, code in `crypto/src/`: `lib/strategy/paper.ts` pure, `components/strategy/Paper.tsx`, POST `{ paper }` to `/api/strategy`, Upstash `strategy:v1:paper`). An idea (coin, up / down, pretend dollars, reason, win / loss / days limits) is written down first and then followed with the page's own daily prices (`/api/strategy/market`), minus 0.6 % for costs, against holding Bitcoin over the same days. No orders, no exchange. Tests: `node --experimental-strip-types scripts/paper-tests.ts` in `crypto/`.
  - One price a day: a limit touched within a day is not seen, and a loss can end past the limit (−17 % with a 10 % limit). Only the six coins of the market data can be tested.
  - The totals count finished ideas only and call fewer than 20 "mostly luck". Keep that wording honest; the page never says what to buy.
- Local run: `npm run dev` in `crypto/`, page at `/finance/strategy`; without a database everything is kept in the browser.
