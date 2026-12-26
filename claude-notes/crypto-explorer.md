# crypto-explorer

- **MES Crypto Explorer** (2026-12-26, /edits 2eca58d63978, `mes.fm/crypto-explorer`, teal `#0f6e84`; linked from /crypto's Important Links; short links /xrp-explorer, /xrpl, /hive-explorer, /btc-explorer, /block-explorer ...). XRP, Hive and Bitcoin with one search box; no key, no backend, no cost. `lib.js` = MESCX (pure), tests `node tool_apps_src/crypto-explorer-tests.js`.
  - **Servers** (each list is tried in order): XRP xrplcluster.com, s2 / s1.ripple.com:51234 (POST without a content type, so no preflight), live ledgers by WebSocket `subscribe ledger`; Hive api.hive.blog, deathwing, arcange (`condenser_api`); Bitcoin mempool.space, blockstream.info (same Esplora API; the miner's name only at mempool's `/api/v1/block/`). Prices CoinGecko.
  - What is looked up is after the `#` (`#xrp/acct/r...`), so it never reaches our server or the stats. `MESCX.secret()` refuses private keys, seeds and recovery words before anything is asked or put in the address.
  - All chains give one row shape (top of lib.js). XRP payments show `delivered_amount`, never `Amount` (partial payment trick); other XRP transactions show the account's own balance change. Bitcoin rows take the change out. Hive history uses the operation filter (money only) with an Everything switch; with a filter a page can come back short, "Show older ones" goes on.
  - The picture ("where the money came from and went") is made only from the entries loaded so far, and says so.
  - Live blocks run only while that card is on screen and the tab is visible.
