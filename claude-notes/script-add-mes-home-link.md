# script-add-mes-home-link

- `add_mes_home_link.py` — appends an always-visible bold "MES.fm" link (to `/`) as the right-most item of the header
  info-bar on every page except the `mes.fm` homepage (~1,000 pages, incl. calculator mini-sites where the bar's own
  "Home" goes to that calculator). Not tagged `info-bar__item--utility`, so `main_js/info-bar-fit.js` never hides it;
  appended last so `main.js`'s `:eq(N)` active-tab index is unaffected. Also patches the `math` and
  `vector-functions-problems-plus` `build.mjs` templates. Idempotent (`info-bar__item--mes` marker).
