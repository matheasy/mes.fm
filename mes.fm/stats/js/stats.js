/* MES Stats -- mes.fm/stats
 *
 * Page-view leaderboard + Views Over Time chart, read from the
 * /api/stats and /api/stats-series endpoints (populated by
 * main_js/track.js beacons). Range tabs, sortable tables, per-page
 * device x source drill-down and the daily/weekly line chart all render
 * client-side from one cached API response per range.
 */
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

const RANGE_LABELS = { '24h': '24 hours', '7d': '7 days', '30d': '30 days', '365d': '365 days', all: 'all time' };
const DEVICE_LABELS = { desktop: 'Desktop', mobile: 'Mobile', tablet: 'Tablet', tv: 'TV', bot: 'Bot', unknown: 'Unknown' };
const DEFAULT_DEVICES = Object.keys(DEVICE_LABELS);
const SOURCE_LABELS = { direct: 'Direct', internal: 'Internal', google: 'Google', googleads: 'Google Ads', search: 'Other Search', social: 'Social', referral: 'Referral' };
const DEFAULT_SOURCES = Object.keys(SOURCE_LABELS);
let savedRange;
try { savedRange = localStorage.getItem('statsRange'); } catch (e) { savedRange = null; }
let currentRange = savedRange || '7d';
if (!(currentRange in RANGE_LABELS)) currentRange = '7d';

// The API already returns up to 50 rows in one (server-cached) call, so
// expanding/collapsing the list below is pure client-side rendering --
// no extra request or API cost per click.
const PAGES_PREVIEW_COUNT = 10;
let topPagesData = [];
let topPagesRange = null; // range the top-pages table above was loaded for
let topPagesDevices = [];
let topPagesSources = [];
let deviceTotalsData = [];
let sourceTotalsData = [];
let countryTotalsData = [];
let countriesSince = '2026-11-21';
let showAllCountries = false;
let showAllPages = false;
const showMoreBtn = document.getElementById('showMorePages');

// Page search: typing filters the loaded top 50 at once, then (after a pause) asks /api/stats?q= to search the
// whole leaderboard (top 3,000 pages) so pages outside the top 50 turn up too, with their full breakdowns.
const pgSearchInput = document.getElementById('pgSearch');
const pgSearchClear = document.getElementById('pgSearchClear');
const pgSearchNote = document.getElementById('pgSearchNote');
let pageQuery = '';
let searchResult = null;      // { key: range|q, rows, meta } from the server
let searchPending = false;
let searchTimer = 0;
const searchCache = new Map();

function queryWords(q) {
  return q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
}
function localMatches(q) {
  const words = queryWords(q);
  return topPagesData.filter(function (p) {
    const hay = (p.site + p.path).toLowerCase();
    return words.every(function (w) { return hay.indexOf(w) !== -1; });
  });
}
function searchKey() { return currentRange + '|' + queryWords(pageQuery).join(' '); }
// Rows the table shows: the top 50, or the search hits (server answer when it is in, else the local filter).
function tableRows() {
  if (!pageQuery) return topPagesData;
  if (searchResult && searchResult.key === searchKey()) return searchResult.rows;
  return localMatches(pageQuery);
}
function highlight(label) {
  const html = escapeHtml(label);
  const words = queryWords(pageQuery).map(function (w) { return escapeHtml(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
  if (!words.length) return html;
  return html.replace(new RegExp('(' + words.join('|') + ')', 'gi'), '<mark>$1</mark>');
}
function renderSearchNote() {
  pgSearchClear.hidden = !pageQuery;
  if (!pageQuery) { pgSearchNote.textContent = ''; return; }
  const res = searchResult && searchResult.key === searchKey() ? searchResult : null;
  if (!res) {
    const n = localMatches(pageQuery).length;
    pgSearchNote.textContent = (searchPending ? 'Searching every page… ' : '') + n + ' of the top ' + topPagesData.length + ' match' + (n === 1 ? 'es' : '') + '.';
    return;
  }
  const m = res.meta;
  if (!m.matches) { pgSearchNote.textContent = 'No page matches “' + pageQuery.trim() + '” in the past ' + RANGE_LABELS[currentRange] + '.'; return; }
  pgSearchNote.textContent = m.matches.toLocaleString() + ' page' + (m.matches === 1 ? '' : 's') + ' match' + (m.matches === 1 ? 'es' : '') +
    ' · ' + m.matchViews.toLocaleString() + ' views' +
    (m.matches > res.rows.length ? ' · showing the ' + res.rows.length + ' most viewed' : '') +
    (m.more ? ' (searched the ' + m.scanned.toLocaleString() + ' most viewed pages)' : '') + '. # = rank among all pages.';
}
async function runSearch() {
  const key = searchKey();
  if (!pageQuery) return;
  if (searchCache.has(key)) { searchResult = searchCache.get(key); searchPending = false; renderTopPages(); return; }
  searchPending = true; renderSearchNote();
  try {
    const res = await fetch('/api/stats?range=' + encodeURIComponent(currentRange) + '&q=' + encodeURIComponent(queryWords(pageQuery).join(' ')));
    if (!res.ok) throw new Error('bad response');
    const data = await res.json();
    if (!data.search) throw new Error('no search');
    const result = { key: key, rows: data.topPages || [], meta: data.search };
    searchCache.set(key, result);
    if (searchKey() === key) searchResult = result;
  } catch (e) {
    // no /api (local preview) or a failure: the local filter of the top 50 stays
  }
  if (searchKey() === key) { searchPending = false; renderTopPages(); }
}
pgSearchInput.addEventListener('input', function () {
  pageQuery = pgSearchInput.value.trim() ? pgSearchInput.value : '';
  showAllPages = !!pageQuery;
  clearTimeout(searchTimer);
  searchPending = !!pageQuery && !searchCache.has(searchKey());
  if (pageQuery) searchTimer = setTimeout(runSearch, 450);
  renderTopPages();
});
pgSearchInput.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && pgSearchInput.value) { e.preventDefault(); pgSearchInput.value = ''; pgSearchInput.dispatchEvent(new Event('input')); }
  if (e.key === 'Enter') { clearTimeout(searchTimer); runSearch(); }
});
pgSearchClear.addEventListener('click', function () {
  pgSearchInput.value = ''; pgSearchInput.dispatchEvent(new Event('input')); pgSearchInput.focus();
});

// Per-table sort state. Text columns (page path, device/source name)
// default to A-Z; numeric columns (views, and each device/source view
// count) default to most-first. Clicking the already-active column just
// flips its direction instead of picking a new default.
let pagesSort = { key: 'views', dir: 'desc' };
let deviceSort = { key: 'views', dir: 'desc' };
let sourceSort = { key: 'views', dir: 'desc' };
let countrySort = { key: 'views', dir: 'desc' };

// Which pages currently have their device x source drill-down open,
// keyed by "site|path". Persists across re-renders (sort clicks, Show
// more) since it's just a Set, not tied to DOM nodes.
const expandedPages = new Set();

// Pages ticked in the table to plot in Views Over Time (max 8, kept in tick
// order). Colors are stable per page while it stays ticked.
const MAX_PICKS = 8;
const SERIES_COLORS = ['#e8590c', '#2f9e44', '#9c36b5', '#d6336c', '#f08c00', '#0c8599', '#5f3dc4', '#868e96'];
let picks = [];
try {
  const saved = JSON.parse(localStorage.getItem('statsPicks') || '[]');
  if (Array.isArray(saved)) picks = saved.filter(function (k) { return typeof k === 'string' && k.indexOf('|') !== -1; }).slice(0, MAX_PICKS);
} catch (e) { picks = []; }
const pickColors = {};
function colorFor(key) {
  if (!pickColors[key]) {
    const used = picks.map(function (k) { return pickColors[k]; });
    pickColors[key] = SERIES_COLORS.find(function (c) { return used.indexOf(c) === -1; }) || SERIES_COLORS[0];
  }
  return pickColors[key];
}
picks.forEach(colorFor);
function savePicks() { try { localStorage.setItem('statsPicks', JSON.stringify(picks)); } catch (e) {} }

function pageKey(p) {
  return p.site + '|' + p.path;
}

// Every subdomain now redirects into mes.fm/<slug>, so "mes.fm" is the
// overwhelming default -- a dedicated Site column on Most Viewed Pages
// would be blank repetition. The rare non-mes.fm row (e.g.
// youtubemoney.mes.fm, a separate site, not one of the consolidated
// subdomains) still needs disambiguating, so its domain is prefixed
// right into the page label instead of getting its own column. Used for
// both display and the "Page" sort key so the two never disagree.
// Pages whose row also counts other addresses (main_js/track.js maps them): shown as a small note after the path.
const PATH_NOTES = { '/polls': 'incl. shared polls /v/…', '/fav': 'incl. short links /f/…', '/reminder': 'incl. short links /r/…', '/party': 'incl. /p/… links' };

function pageLabel(p) {
  return p.site === 'mes.fm' ? p.path : (p.site + p.path);
}

function isTextSortKey(key) {
  return key === 'path' || key === 'device' || key === 'source';
}

function toggleSort(state, key) {
  if (state.key === key) {
    state.dir = state.dir === 'desc' ? 'asc' : 'desc';
  } else {
    state.key = key;
    state.dir = isTextSortKey(key) ? 'asc' : 'desc';
  }
}

// Reads a per-device or per-source view count off a row -- the two
// breakdowns live in separate objects but their category names never
// collide (desktop/mobile/... vs direct/google/...), so one lookup
// covers both.
function breakdownValue(row, key) {
  return (row.deviceViews && row.deviceViews[key]) || (row.sourceViews && row.sourceViews[key]) || 0;
}

function compareRows(a, b, key) {
  if (key === 'views') return a.views - b.views;
  if (key === 'path') return pageLabel(a).localeCompare(pageLabel(b));
  if (key === 'device') return (DEVICE_LABELS[a.device] || a.device || '').localeCompare(DEVICE_LABELS[b.device] || b.device || '');
  if (key === 'source') return (SOURCE_LABELS[a.source] || a.source || '').localeCompare(SOURCE_LABELS[b.source] || b.source || '');
  // Anything else is a per-device or per-source view-count column.
  return breakdownValue(a, key) - breakdownValue(b, key);
}

function sortRows(rows, state) {
  const sign = state.dir === 'desc' ? -1 : 1;
  return rows.slice().sort(function (a, b) { return sign * compareRows(a, b, state.key); });
}

function sortArrow(state, key) {
  if (state.key !== key) return '';
  return state.dir === 'desc' ? ' ▼' : ' ▲';
}

function thCell(label, key, state, extraClass) {
  const classes = ['sortable'];
  if (extraClass) classes.push(extraClass);
  const isActive = state.key === key;
  if (isActive) classes.push('active-sort');
  const ariaSort = isActive ? (state.dir === 'desc' ? 'descending' : 'ascending') : 'none';
  return '<th class="' + classes.join(' ') + '" data-sort-key="' + key + '" aria-sort="' + ariaSort + '">' +
    escapeHtml(label) + sortArrow(state, key) + '</th>';
}

function setActiveTab() {
  document.querySelectorAll('#rangeTabs .range-tab').forEach(function (btn) {
    btn.classList.toggle('active', btn.dataset.range === currentRange);
  });
}

// Only show a device/source column if at least one displayed row
// actually has views from it -- keeps the table from filling up with
// all-zero TV/Bot/Referral columns before that kind of traffic has
// shown up.
function visibleDevices(rows, devices) {
  return (devices || DEFAULT_DEVICES).filter(function (d) {
    return rows.some(function (r) { return r.deviceViews && r.deviceViews[d] > 0; });
  });
}

function visibleSources(rows, sources) {
  return (sources || DEFAULT_SOURCES).filter(function (s) {
    return rows.some(function (r) { return r.sourceViews && r.sourceViews[s] > 0; });
  });
}

function breakdownCell(row, key) {
  return '<td class="views">' + breakdownValue(row, key).toLocaleString() + '</td>';
}

function matrixValue(matrix, device, source) {
  return (matrix && matrix[device] && matrix[device][source]) || 0;
}

// The full device x source cross-tab for one page, e.g. exactly "100
// desktop which is 90 direct, 0 internal, 1 google, ..." -- flattening
// this into columns on the main table would mean 6 devices x 6 sources
// = 36 columns per page, which is unreadable, so it lives in a small
// per-page table instead, opened on demand. Device rows are limited to
// ones with any traffic on this page; source columns always show all of
// them (including zeros) since the whole point is seeing the split.
function renderMatrixDetail(p) {
  const matrix = p.deviceSourceMatrix;
  const rowDevices = DEFAULT_DEVICES.filter(function (d) {
    return DEFAULT_SOURCES.some(function (s) { return matrixValue(matrix, d, s) > 0; });
  });

  if (!rowDevices.length) {
    return '<div class="matrix-wrap"><em>No device/source breakdown recorded for this page yet.</em></div>';
  }

  const headCells = '<th></th>' + DEFAULT_SOURCES.map(function (s) {
    return '<th>' + escapeHtml(SOURCE_LABELS[s] || s) + '</th>';
  }).join('') + '<th>Total</th>';

  const bodyRows = rowDevices.map(function (d) {
    const cells = DEFAULT_SOURCES.map(function (s) {
      return '<td>' + matrixValue(matrix, d, s).toLocaleString() + '</td>';
    }).join('');
    const rowTotal = DEFAULT_SOURCES.reduce(function (sum, s) { return sum + matrixValue(matrix, d, s); }, 0);
    return '<tr><td>' + escapeHtml(DEVICE_LABELS[d] || d) + '</td>' + cells + '<td>' + rowTotal.toLocaleString() + '</td></tr>';
  }).join('');

  const footCells = DEFAULT_SOURCES.map(function (s) {
    const colTotal = rowDevices.reduce(function (sum, d) { return sum + matrixValue(matrix, d, s); }, 0);
    return '<td>' + colTotal.toLocaleString() + '</td>';
  }).join('');
  const grandTotal = rowDevices.reduce(function (sum, d) {
    return sum + DEFAULT_SOURCES.reduce(function (s2, s) { return s2 + matrixValue(matrix, d, s); }, 0);
  }, 0);

  return '<div class="matrix-wrap"><table class="matrix-table">' +
    '<thead><tr>' + headCells + '</tr></thead>' +
    '<tbody>' + bodyRows + '</tbody>' +
    '<tfoot><tr><td>Total</td>' + footCells + '<td>' + grandTotal.toLocaleString() + '</td></tr></tfoot>' +
    '</table></div>';
}

// --- Draggable Page column ---------------------------------------------------------------------------------------------
// A handle on the Page header's right edge resizes the frozen Page column (mouse, touch and pen via Pointer Events; arrow
// keys when focused; double-click / double-tap resets). The width lives in the --page-col-w CSS variable on the table,
// which the .page-w-set rules in the page CSS turn into the column width and the path-ellipsis cap, and is remembered in
// localStorage. The header row is rebuilt on every render, so the handle is re-attached each time; the table itself
// (and so the width) persists.
const PAGE_COL_KEY = 'statsPageColW';
const PAGE_COL_MIN = 90;
let pageColRestored = false;
let lastHandleTap = 0;

function setPageColWidth(px, save) {
  const table = document.getElementById('topPagesHead').closest('table');
  if (px == null) {
    table.classList.remove('page-w-set');
    table.style.removeProperty('--page-col-w');
    if (save) { try { localStorage.removeItem(PAGE_COL_KEY); } catch (e) { /* private mode */ } }
    return null;
  }
  const max = Math.max(PAGE_COL_MIN + 40, table.parentElement.clientWidth - 160);
  const w = Math.round(Math.min(max, Math.max(PAGE_COL_MIN, px)));
  table.style.setProperty('--page-col-w', w + 'px');
  table.classList.add('page-w-set');
  if (save) { try { localStorage.setItem(PAGE_COL_KEY, String(w)); } catch (e) { /* private mode */ } }
  return w;
}

function attachPageColResizer() {
  const th = document.querySelector('#topPagesHead th.sticky-left');
  if (!th) return;
  if (!pageColRestored) {
    pageColRestored = true;
    try {
      const saved = parseInt(localStorage.getItem(PAGE_COL_KEY), 10);
      if (saved > 0) setPageColWidth(saved, false);
    } catch (e) { /* private mode */ }
  }
  const handle = document.createElement('span');
  handle.className = 'col-resizer';
  handle.tabIndex = 0;
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', 'Resize the Page column (double-click to reset)');
  handle.title = 'Drag to resize the Page column. Double-click to reset.';
  th.appendChild(handle);

  // a drag ends in a click on the handle; without this it would bubble to the header's sort handler
  handle.addEventListener('click', function (e) { e.stopPropagation(); });
  handle.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    setPageColWidth(th.getBoundingClientRect().width + (e.key === 'ArrowRight' ? 16 : -16), true);
  });
  handle.addEventListener('pointerdown', function (e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = th.getBoundingClientRect().width;
    try { handle.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
    document.body.classList.add('col-resizing');
    handle.classList.add('dragging');
    function move(ev) { setPageColWidth(startW + ev.clientX - startX, false); }
    function up(ev) {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      try { handle.releasePointerCapture(ev.pointerId); } catch (err) { /* already released */ }
      document.body.classList.remove('col-resizing');
      handle.classList.remove('dragging');
      if (Math.abs(ev.clientX - startX) < 4) {  // a tap, not a drag: two quick taps reset (works for mouse and touch)
        const now = Date.now();
        if (now - lastHandleTap < 400) { lastHandleTap = 0; setPageColWidth(null, true); return; }
        lastHandleTap = now;
        return;
      }
      setPageColWidth(th.getBoundingClientRect().width, true);
    }
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
}

function renderTopPages() {
  const topPagesHead = document.getElementById('topPagesHead');
  const topPagesBody = document.getElementById('topPagesBody');
  const topPagesFoot = document.getElementById('topPagesFoot');
  if (!topPagesData.length) {
    topPagesHead.innerHTML = '<tr>' + thCell('Page', 'path', pagesSort, 'sticky-col sticky-left') + thCell('Views', 'views', pagesSort, 'views sticky-col sticky-right') + '</tr>';
    attachPageColResizer();
    topPagesBody.innerHTML = '<tr><td colspan="99" class="empty-state">No data for the past ' + RANGE_LABELS[currentRange] + '.</td></tr>';
    topPagesFoot.innerHTML = '';
    showMoreBtn.style.display = 'none';
    return;
  }

  renderSearchNote();
  const rows = tableRows();
  const devices = topPagesDevices;
  const sources = topPagesSources;
  const sorted = sortRows(rows, pagesSort);
  const visible = showAllPages ? sorted : sorted.slice(0, PAGES_PREVIEW_COUNT);
  const breakdownKeys = devices.concat(sources);

  // Page and Views are frozen at either edge (position: sticky) so both
  // stay visible while scrolling through the device/source columns in
  // between -- helps on any screen width, not just wide desktops.
  topPagesHead.innerHTML = '<tr>' + thCell('Page', 'path', pagesSort, 'sticky-col sticky-left') +
    breakdownKeys.map(function (k) { return thCell(DEVICE_LABELS[k] || SOURCE_LABELS[k] || k, k, pagesSort, 'views'); }).join('') +
    thCell('Views', 'views', pagesSort, 'views sticky-col sticky-right') + '</tr>';
  attachPageColResizer();

  if (!rows.length) {
    topPagesBody.innerHTML = '<tr><td colspan="99" class="empty-state">' + (searchPending ? 'Searching every page&hellip;' : 'No page matches that search.') + '</td></tr>';
    topPagesFoot.innerHTML = '';
    showMoreBtn.style.display = 'none';
    return;
  }

  const maxViews = sorted.reduce(function (m, p) { return Math.max(m, p.views); }, 0) || 1;
  topPagesBody.innerHTML = visible.map(function (p) {
    const url = 'https://' + p.site + p.path;
    const label = pageLabel(p);
    const key = pageKey(p);
    const isExpanded = expandedPages.has(key);
    const toggle = '<button type="button" class="expand-toggle" data-page-key="' + escapeHtml(key) + '" aria-expanded="' + isExpanded + '" title="Show device, source and country breakdown">' + (isExpanded ? '▾' : '▸') + '</button>';
    const picked = picks.indexOf(key) !== -1;
    const pick = '<input type="checkbox" class="pg-pick" data-page-key="' + escapeHtml(key) + '" title="Show in chart" aria-label="Show ' + escapeHtml(label) + ' in chart"' +
      (picked ? ' checked style="accent-color:' + colorFor(key) + '"' : (picks.length >= MAX_PICKS ? ' disabled' : '')) + '>';
    const row = '<tr><td class="page-cell sticky-col sticky-left">' + pick + toggle + '<a href="' + escapeHtml(url) + '" title="' + escapeHtml(label) + '" target="_blank" rel="noopener"><span class="page-path">' + (pageQuery && p.rank ? '<span class="pg-rank">#' + p.rank + '</span>' : '') + (pageQuery ? highlight(label) : escapeHtml(label)) + '</span></a>' + (p.site === 'mes.fm' && PATH_NOTES[p.path] ? ' <small class="pg-note" style="opacity:.7;font-size:.8em;white-space:nowrap">' + PATH_NOTES[p.path] + '</small>' : '') + '</td>' +
      breakdownKeys.map(function (k) { return breakdownCell(p, k); }).join('') +
      '<td class="views sticky-col sticky-right pv-cell">' + p.views.toLocaleString() + '<span class="pv-bar" aria-hidden="true"><i style="width:' + Math.max(2, p.views / maxViews * 100).toFixed(1) + '%' + (picked ? ';background:' + colorFor(key) : '') + '"></i></span></td></tr>';
    if (!isExpanded) return row;
    return row + '<tr class="detail-row"><td colspan="99">' + renderMatrixDetail(p) + '<div class="pg-cc" data-page-key="' + escapeHtml(key) + '">' + pageCountriesHtml(key) + '</div></td></tr>';
  }).join('');
  loadExpandedCountries();

  // Totals reflect the full top-N dataset (not just the "Show N" preview
  // slice), same as Views by Device/Source -- but unlike those tables
  // this ISN'T every page ever viewed, just the leaderboard's top N, so
  // the label says so rather than implying a true grand total.
  const totalViews = rows.reduce(function (sum, p) { return sum + p.views; }, 0);
  const breakdownTotals = breakdownKeys.map(function (k) {
    const sum = rows.reduce(function (acc, p) { return acc + breakdownValue(p, k); }, 0);
    return '<td class="views">' + sum.toLocaleString() + '</td>';
  }).join('');
  topPagesFoot.innerHTML = '<tr><td class="sticky-col sticky-left">' + (pageQuery ? 'Total (' + rows.length + ' shown)' : 'Total (top ' + rows.length + ')') + '</td>' + breakdownTotals + '<td class="views sticky-col sticky-right">' + totalViews.toLocaleString() + '</td></tr>';

  if (rows.length > PAGES_PREVIEW_COUNT) {
    showMoreBtn.style.display = 'block';
    showMoreBtn.textContent = showAllPages ? 'Show top ' + PAGES_PREVIEW_COUNT : 'Show all (' + rows.length + ')';
  } else {
    showMoreBtn.style.display = 'none';
  }
}

const DEVICE_COLORS = { desktop: '#2f80ed', mobile: '#27ae60', tablet: '#f2994a', tv: '#9b51e0', bot: '#8e99a8', unknown: '#c4c9d1' };
const SOURCE_COLORS = { direct: '#2f80ed', internal: '#8e99a8', google: '#eb5757', googleads: '#f2c94c', search: '#f2994a', social: '#9b51e0', referral: '#27ae60' };

function compactNum(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return n.toLocaleString();
}
function pctText(v, total) {
  if (!total) return '0%';
  const p = v / total * 100;
  return (p >= 10 || p === 0 ? p.toFixed(0) : p.toFixed(1)) + '%';
}

// Donut of the same rows the table shows (circumference 100, so a slice's
// dash length is its percentage), with the total in the middle.
function donutSvg(rows, total, colors, labels, keyName) {
  let offset = 0;
  const segs = rows.filter(function (r) { return r.views > 0; }).map(function (r) {
    const frac = r.views / total * 100;
    const key = r[keyName];
    const seg = '<circle class="dn-seg" cx="21" cy="21" r="15.9155" fill="none" stroke="' + (colors[key] || '#c4c9d1') + '" stroke-width="6" stroke-dasharray="' + Math.max(frac - (rows.length > 1 ? 0.35 : 0), 0.05) + ' ' + (100 - frac) + '" stroke-dashoffset="' + (-offset) + '"><title>' + escapeHtml(String(labels[key] || key).replace(/<[^>]*>/g, '')) + ': ' + r.views.toLocaleString() + ' (' + pctText(r.views, total) + ')</title></circle>';
    offset += frac;
    return seg;
  }).join('');
  return '<svg viewBox="0 0 42 42" role="img" aria-label="Share of views"><g transform="rotate(-90 21 21)">' + segs + '</g>' +
    '<text class="dn-total" x="21" y="21.6" text-anchor="middle">' + compactNum(total) + '</text>' +
    '<text class="dn-sub" x="21" y="26.4" text-anchor="middle">views</text></svg>';
}

function renderBreakdown(cfg) {
  const head = document.getElementById(cfg.id + 'Head');
  const body = document.getElementById(cfg.id + 'Body');
  const foot = document.getElementById(cfg.id + 'Foot');
  const donut = document.getElementById(cfg.id + 'Donut');
  const headHtml = '<tr>' + thCell(cfg.title, cfg.keyName, cfg.sort) + thCell('Views', 'views', cfg.sort, 'views') + '<th class="views share-h">Share</th></tr>';
  head.innerHTML = headHtml;
  if (!cfg.data.length) {
    body.innerHTML = '<tr><td colspan="99" class="empty-state">' + (cfg.empty || 'No data for the past ' + RANGE_LABELS[currentRange] + '.') + '</td></tr>';
    foot.innerHTML = '';
    donut.innerHTML = '';
    return;
  }
  const sorted = cfg.sort.key === '__keep' ? cfg.data.slice() : sortRows(cfg.data, cfg.sort);
  if (cfg.extra && cfg.extra.views > 0) sorted.push(cfg.extra); // always last, whatever the sort
  const total = sorted.reduce(function (sum, r) { return sum + r.views; }, 0);
  body.innerHTML = sorted.map(function (r) {
    const key = r[cfg.keyName];
    const color = cfg.colors[key] || '#c4c9d1';
    const share = total ? r.views / total * 100 : 0;
    return '<tr><td><span class="dot" style="background:' + color + '"></span>' + (cfg.labels[key] || escapeHtml(key)) + '</td>' +
      '<td class="views">' + r.views.toLocaleString() + '</td>' +
      '<td class="views share"><span class="share-bar"><i style="width:' + share.toFixed(1) + '%;background:' + color + '"></i></span><span class="share-pct">' + pctText(r.views, total) + '</span></td></tr>';
  }).join('');
  foot.innerHTML = '<tr><td>Total</td><td class="views">' + total.toLocaleString() + '</td><td class="views share"><span class="share-pct">100%</span></td></tr>';
  donut.innerHTML = donutSvg(sorted, total, cfg.colors, cfg.labels, cfg.keyName);
}

function renderDeviceTotals() {
  renderBreakdown({ id: 'deviceTotals', title: 'Device', keyName: 'device', data: deviceTotalsData, sort: deviceSort, labels: DEVICE_LABELS, colors: DEVICE_COLORS });
}

// Source tracking began a week after device tracking (2026-08-27 vs 09-03),
// so the 365d / all-time device total is larger. Show that gap as its own
// row so the two tables add up to the same number.
function renderSourceTotals() {
  const deviceSum = deviceTotalsData.reduce(function (sum, d) { return sum + d.views; }, 0);
  const sourceSum = sourceTotalsData.reduce(function (sum, d) { return sum + d.views; }, 0);
  const labels = Object.assign({}, SOURCE_LABELS, { unrecorded: '<span title="Views from before traffic-source tracking started (Sep 3, 2026)">Not recorded</span>' });
  const colors = Object.assign({}, SOURCE_COLORS, { unrecorded: '#d5d9de' });
  renderBreakdown({ id: 'sourceTotals', title: 'Source', keyName: 'source', data: sourceTotalsData, sort: sourceSort, labels: labels, colors: colors,
    extra: { source: 'unrecorded', views: sourceTotalsData.length ? deviceSum - sourceSum : 0 } });
}

// ---- Countries per page (api/track.js counts pageviews:pagecountries since 2026-11-22) ----
// /api/stats?pc=page&page=<site|path> -> that page's countries; ?pc=country&cc=XX -> pages viewed from one country.
const PAGE_CC_SINCE = '2026-11-22';
const pcCache = {}; // range|kind|key -> { rows, total, all } or 'loading' / 'error'
function pcFetch(kind, key) {
  const id = currentRange + '|' + kind + '|' + key;
  const c = pcCache[id];
  if (c && c !== 'error') return Promise.resolve(c);
  pcCache[id] = 'loading';
  const q = kind === 'page' ? '&pc=page&page=' + encodeURIComponent(key) : '&pc=country&cc=' + encodeURIComponent(key);
  return fetch('/api/stats?range=' + encodeURIComponent(currentRange) + q)
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (j) { pcCache[id] = { rows: j.rows || [], total: j.total || 0 }; return pcCache[id]; })
    .catch(function () { pcCache[id] = 'error'; return 'error'; });
}
function pcShareRows(rows, total, labelFn, max) {
  return rows.slice(0, max).map(function (r) {
    const w = rows[0].views ? Math.max(1.5, r.views / rows[0].views * 100) : 0;
    return '<tr><td>' + labelFn(r) + '</td><td class="views">' + r.views.toLocaleString() + '</td>' +
      '<td class="views share"><span class="pc-bar"><i style="width:' + w.toFixed(1) + '%"></i></span> <span class="share-pct">' + pctText(r.views, total) + '</span></td></tr>';
  }).join('');
}
function pageCountriesHtml(key) {
  const c = pcCache[currentRange + '|page|' + key];
  if (!c || c === 'loading') return '<p class="pg-cc-msg">Loading countries&hellip;</p>';
  if (c === 'error') return '<p class="pg-cc-msg">Could not load the countries for this page.</p>';
  if (!c.rows.length) return '<p class="pg-cc-msg">No countries recorded for this page in the past ' + RANGE_LABELS[currentRange] + ' (countries per page are counted from ' + fmtDate(PAGE_CC_SINCE) + ').</p>';
  const many = c.rows.length > 12;
  return '<div class="pg-cc-head">Countries <small>(' + c.rows.length + ', counted from ' + fmtDate(PAGE_CC_SINCE) + ')</small></div>' +
    '<table class="pg-cc-table"><tbody>' + pcShareRows(c.rows, c.total, function (r) { return countryLabel(r.country); }, many && !c.all ? 12 : 300) + '</tbody></table>' +
    (many ? '<button type="button" class="pg-cc-more" data-page-key="' + escapeHtml(key) + '">' + (c.all ? 'Show fewer' : 'Show all ' + c.rows.length + ' countries') + '</button>' : '');
}
function loadExpandedCountries() {
  expandedPages.forEach(function (key) {
    const c = pcCache[currentRange + '|page|' + key];
    if (c && c !== 'error') return;
    pcFetch('page', key).then(function () {
      document.querySelectorAll('.pg-cc').forEach(function (el) {
        if (el.dataset.pageKey === key) el.innerHTML = pageCountriesHtml(key);
      });
    });
  });
}
document.getElementById('topPagesBody').addEventListener('click', function (e) {
  const b = e.target.closest('.pg-cc-more');
  if (!b) return;
  const c = pcCache[currentRange + '|page|' + b.dataset.pageKey];
  if (!c || typeof c !== 'object') return;
  c.all = !c.all;
  b.closest('.pg-cc').innerHTML = pageCountriesHtml(b.dataset.pageKey);
});
let ccPagesShown = '';
let ccPagesAll = false;
let ccScrollNext = false;
// The box lives in a detail row right under its country's row (moved there by
// placeCountryPagesBox); it goes back to its spot under the table before the
// country table is redrawn, so innerHTML never destroys it.
function ccBoxHome() {
  const box = document.getElementById('ccPagesBox');
  const btn = document.getElementById('showMoreCountries');
  if (box && btn && box.previousElementSibling !== btn) btn.after(box);
  return box;
}
function placeCountryPagesBox(scroll) {
  const box = document.getElementById('ccPagesBox');
  if (!box || !ccPagesShown) return;
  let row = null;
  document.querySelectorAll('#countryTotalsBody .cc-pages').forEach(function (b) { if (b.dataset.cc === ccPagesShown) row = b.closest('tr'); });
  if (!row) return; // folded into "Other countries": stays under the table
  const tr = document.createElement('tr');
  tr.className = 'cc-detail-row';
  const td = document.createElement('td');
  td.colSpan = 3;
  tr.appendChild(td);
  row.after(tr);
  td.appendChild(box);
  row.classList.add('cc-open');
  if (scroll) {
    const r = row.getBoundingClientRect();
    if (r.top < 70 || r.top > window.innerHeight * 0.45) row.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
const CC_PAGES_TOP = 8;
function renderCountryPages() {
  const box = document.getElementById('ccPagesBox');
  if (!box) return;
  if (!ccPagesShown) { box.hidden = true; box.innerHTML = ''; ccBoxHome(); return; }
  box.hidden = false;
  const cc = ccPagesShown;
  const c = pcCache[currentRange + '|country|' + cc];
  const head = '<div class="cc-pages-head"><b>Pages viewed from ' + countryLabel(cc) + '</b> <small>past ' + RANGE_LABELS[currentRange] +
    (c && typeof c === 'object' && c.rows.length ? ' · ' + c.rows.length + ' page' + (c.rows.length === 1 ? '' : 's') + ' · ' + c.total.toLocaleString() + ' views' : '') + '</small>' +
    '<button type="button" class="cc-pages-close" aria-label="Close" title="Close">&times;</button></div>';
  if (!c || c === 'loading') { box.innerHTML = head + '<p class="pg-cc-msg">Loading&hellip;</p>'; return; }
  if (c === 'error') { box.innerHTML = head + '<p class="pg-cc-msg">Could not load the pages for this country.</p>'; return; }
  if (!c.rows.length) { box.innerHTML = head + '<p class="pg-cc-msg">No pages recorded yet: countries per page are counted from ' + fmtDate(PAGE_CC_SINCE) + '.</p>'; return; }
  const many = c.rows.length > 25;
  const colors = {}, labels = {};
  const top = c.rows.slice(0, CC_PAGES_TOP).map(function (r, i) {
    const k = r.site + '|' + r.path;
    colors[k] = COUNTRY_PALETTE[i % COUNTRY_PALETTE.length];
    labels[k] = pageLabel(r);
    return { k: k, views: r.views };
  });
  const rest = c.rows.slice(CC_PAGES_TOP).reduce(function (a, r) { return a + r.views; }, 0);
  if (rest > 0) { top.push({ k: '__rest', views: rest }); colors.__rest = COUNTRY_OTHER; labels.__rest = 'Other pages (' + (c.rows.length - CC_PAGES_TOP) + ')'; }
  const max = c.rows[0].views || 1;
  const rows = c.rows.slice(0, many && !ccPagesAll ? 25 : 300).map(function (r, i) {
    const col = i < CC_PAGES_TOP ? COUNTRY_PALETTE[i % COUNTRY_PALETTE.length] : COUNTRY_OTHER;
    const w = Math.max(1.5, r.views / max * 100);
    return '<tr><td class="ccp-page"><span class="dot" style="background:' + col + '"></span><a href="' + escapeHtml('https://' + r.site + r.path) + '" target="_blank" rel="noopener">' + escapeHtml(pageLabel(r)) + '</a></td>' +
      '<td class="ccp-bar"><span class="ccp-track"><i style="width:' + w.toFixed(1) + '%;background:' + col + '"></i></span></td>' +
      '<td class="views">' + r.views.toLocaleString() + '</td><td class="views ccp-pct">' + pctText(r.views, c.total) + '</td></tr>';
  }).join('');
  box.innerHTML = head + '<div class="brk ccp-brk"><div class="brk-donut ccp-donut">' + donutSvg(top, c.total, colors, labels, 'k') + '</div>' +
    '<div class="table-wrap"><table class="pg-cc-table ccp-table"><tbody>' + rows + '</tbody></table></div></div>' +
    (many ? '<button type="button" class="pg-cc-more cc-pages-more">' + (ccPagesAll ? 'Show fewer' : 'Show all ' + c.rows.length + ' pages') + '</button>' : '');
}
function showCountryPages(cc) {
  ccPagesShown = ccPagesShown === cc ? '' : cc;
  ccPagesAll = false;
  renderCountryPages();
  if (!ccPagesShown) return;
  pcFetch('country', cc).then(function () { if (ccPagesShown === cc) renderCountryPages(); });
}
document.addEventListener('click', function (e) {
  const b = e.target.closest('#ccPagesBox .cc-pages-close, #ccPagesBox .cc-pages-more');
  if (!b) return;
  if (b.classList.contains('cc-pages-close')) { ccPagesShown = ''; renderCountryPages(); renderCountryTotals(); return; }
  ccPagesAll = !ccPagesAll;
  renderCountryPages();
});

// ---- Countries (api/track.js counts Vercel's x-vercel-ip-country header since 2026-11-21) ----
const COUNTRY_PALETTE = ['#2f80ed', '#eb5757', '#27ae60', '#f2994a', '#9b51e0', '#f2c94c', '#0c8599', '#d6336c', '#5c940d', '#5f3dc4'];
const COUNTRY_OTHER = '#a0a8b2';
const COUNTRIES_PREVIEW = 12;
let regionNames = null;
try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { /* old browser: codes only */ }
function countryName(cc) {
  if (cc === 'XX') return 'Unknown';
  if (cc === 'others') return 'Other countries';
  try { return (regionNames && regionNames.of(cc)) || cc; } catch (e) { return cc; }
}
function countryFlag(cc) {
  if (!/^[A-Z]{2}$/.test(cc) || cc === 'XX') return '';
  return String.fromCodePoint(127397 + cc.charCodeAt(0), 127397 + cc.charCodeAt(1));
}
// colour by rank in this range's country list (so the table, donut and chart lines match)
function countryColors() {
  const map = { XX: '#c4c9d1', others: COUNTRY_OTHER, unrecorded: '#d5d9de' };
  countryTotalsData.slice().sort(function (a, b) { return b.views - a.views; }).filter(function (r) { return r.country !== 'XX'; })
    .forEach(function (r, i) { map[r.country] = i < COUNTRY_PALETTE.length ? COUNTRY_PALETTE[i] : COUNTRY_OTHER; });
  return map;
}
function countryLabel(cc) {
  const f = countryFlag(cc);
  return (f ? '<span class="flag" aria-hidden="true">' + f + '</span>' : '') + escapeHtml(countryName(cc));
}
function renderCountryTotals() {
  ccBoxHome();
  const colors = countryColors();
  const labels = {};
  countryTotalsData.forEach(function (r) {
    labels[r.country] = '<button type="button" class="cc-pick' + (breakdown === 'cc:' + r.country ? ' on' : '') + '" data-cc="' + escapeHtml(r.country) + '" title="Show only ' + escapeHtml(countryName(r.country)) + ' in Views Over Time">' + countryLabel(r.country) + '</button>' + (r.country === 'XX' ? '' : ' <button type="button" class="cc-pages' + (ccPagesShown === r.country ? ' on' : '') + '" data-cc="' + escapeHtml(r.country) + '" title="Pages viewed from ' + escapeHtml(countryName(r.country)) + '">Pages</button>');
  });
  labels.unrecorded = '<span title="Views from before country counting started (' + fmtDate(countriesSince) + ')">Not recorded (before ' + fmtDate(countriesSince) + ')</span>';
  const deviceSum = deviceTotalsData.reduce(function (sum, d) { return sum + d.views; }, 0);
  const countrySum = countryTotalsData.reduce(function (sum, d) { return sum + d.views; }, 0);
  const sorted = sortRows(countryTotalsData, countrySort);
  const many = sorted.length > COUNTRIES_PREVIEW + 2;
  const shown = many && !showAllCountries ? sorted.slice(0, COUNTRIES_PREVIEW) : sorted;
  // rows left out of the preview fold into one "Other countries" row so the shares still add up
  const rest = many && !showAllCountries ? sorted.slice(COUNTRIES_PREVIEW).reduce(function (a, r) { return a + r.views; }, 0) : 0;
  const data = rest ? shown.concat([{ country: 'others', views: rest }]) : shown;
  labels.others = escapeHtml(countryName('others')) + ' (' + (sorted.length - COUNTRIES_PREVIEW) + ')';
  renderBreakdown({ id: 'countryTotals', title: 'Country', keyName: 'country', data: data, sort: { key: '__keep', dir: 'desc' }, labels: labels, colors: colors,
    extra: { country: 'unrecorded', views: countryTotalsData.length ? Math.max(0, deviceSum - countrySum) : 0 },
    empty: 'No country data for the past ' + RANGE_LABELS[currentRange] + ' yet: countries are counted from ' + fmtDate(countriesSince) + '.' });
  // renderBreakdown re-sorts by cfg.sort; the '__keep' key leaves our order (and the Others row) as it is
  const head = document.getElementById('countryTotalsHead');
  head.innerHTML = '<tr>' + thCell('Country', 'country', countrySort) + thCell('Views', 'views', countrySort, 'views') + '<th class="views share-h">Share</th></tr>';
  const btn = document.getElementById('showMoreCountries');
  btn.style.display = many ? '' : 'none';
  btn.textContent = showAllCountries ? 'Show fewer countries' : 'Show all ' + sorted.length + ' countries';
  placeCountryPagesBox(ccScrollNext);
  ccScrollNext = false;
}
document.getElementById('showMoreCountries').addEventListener('click', function () {
  showAllCountries = !showAllCountries;
  renderCountryTotals();
});
document.getElementById('countryTotalsHead').addEventListener('click', function (e) {
  const th = e.target.closest('th[data-sort-key]');
  if (!th) return;
  toggleSort(countrySort, th.dataset.sortKey);
  renderCountryTotals();
});
document.getElementById('countryTotalsBody').addEventListener('click', function (e) {
  const pg = e.target.closest('.cc-pages');
  if (pg) { showCountryPages(pg.dataset.cc); ccScrollNext = true; renderCountryTotals(); return; }
  const b = e.target.closest('.cc-pick');
  if (!b) return;
  setCountryFilter(breakdown === 'cc:' + b.dataset.cc ? 'all' : b.dataset.cc);
  const chart = document.getElementById('tsChart');
  if (chart && chart.getBoundingClientRect().top < 0) chart.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

showMoreBtn.addEventListener('click', function () {
  showAllPages = !showAllPages;
  renderTopPages();
});

document.getElementById('topPagesHead').addEventListener('click', function (e) {
  const th = e.target.closest('th[data-sort-key]');
  if (!th) return;
  toggleSort(pagesSort, th.dataset.sortKey);
  renderTopPages();
});

document.getElementById('topPagesBody').addEventListener('click', function (e) {
  const btn = e.target.closest('.expand-toggle');
  if (!btn) return;
  const key = btn.dataset.pageKey;
  if (expandedPages.has(key)) {
    expandedPages.delete(key);
  } else {
    expandedPages.add(key);
  }
  renderTopPages();
});

document.getElementById('deviceTotalsHead').addEventListener('click', function (e) {
  const th = e.target.closest('th[data-sort-key]');
  if (!th) return;
  toggleSort(deviceSort, th.dataset.sortKey);
  renderDeviceTotals();
});

document.getElementById('sourceTotalsHead').addEventListener('click', function (e) {
  const th = e.target.closest('th[data-sort-key]');
  if (!th) return;
  toggleSort(sourceSort, th.dataset.sortKey);
  renderSourceTotals();
});

async function loadStats() {
  setActiveTab();
  document.getElementById('topPagesBody').innerHTML = '<tr><td colspan="99" class="empty-state">Loading&hellip;</td></tr>';
  document.getElementById('topPagesFoot').innerHTML = '';
  showMoreBtn.style.display = 'none';
  document.getElementById('deviceTotalsBody').innerHTML = '<tr><td colspan="99" class="empty-state">Loading&hellip;</td></tr>';
  document.getElementById('deviceTotalsFoot').innerHTML = '';
  document.getElementById('sourceTotalsBody').innerHTML = '<tr><td colspan="99" class="empty-state">Loading&hellip;</td></tr>';
  document.getElementById('sourceTotalsFoot').innerHTML = '';
  document.getElementById('countryTotalsBody').innerHTML = '<tr><td colspan="99" class="empty-state">Loading&hellip;</td></tr>';
  document.getElementById('countryTotalsFoot').innerHTML = '';
  document.getElementById('updatedAt').textContent = 'Loading stats…';

  try {
    const res = await fetch('/api/stats?range=' + encodeURIComponent(currentRange));
    if (!res.ok) throw new Error('bad response');
    const data = await res.json();
    const devices = data.devices && data.devices.length ? data.devices : DEFAULT_DEVICES;
    const sources = data.sources && data.sources.length ? data.sources : DEFAULT_SOURCES;

    topPagesData = data.topPages || [];
    topPagesRange = currentRange;
    if (breakdown === 'pages') ensureTopPageSeries();
    topPagesDevices = visibleDevices(topPagesData, devices);
    topPagesSources = visibleSources(topPagesData, sources);
    showAllPages = !!pageQuery;
    renderTopPages();
    if (pageQuery) runSearch();

    deviceTotalsData = data.deviceTotals || [];
    renderDeviceTotals();

    sourceTotalsData = data.sourceTotals || [];
    renderSourceTotals();

    countryTotalsData = data.countryTotals || [];
    if (ccPagesShown) { renderCountryPages(); pcFetch('country', ccPagesShown).then(renderCountryPages); }
    if (data.countriesSince) countriesSince = data.countriesSince;
    renderCountryTotals();
    if (tsRawPoints.length) renderBreakRow(); // the country picker lists this range's countries

    document.getElementById('updatedAt').textContent = 'Last updated: ' + new Date(data.updatedAt).toLocaleString();
  } catch (e) {
    document.getElementById('updatedAt').textContent = 'Stats are temporarily unavailable.';
  }
}

document.getElementById('rangeTabs').addEventListener('click', function (e) {
  const btn = e.target.closest('.range-tab');
  if (!btn || btn.dataset.range === currentRange) return;
  currentRange = btn.dataset.range;
  try { localStorage.setItem('statsRange', currentRange); } catch (e) {}
  loadStats();
  loadTimeSeries();
});

loadStats();

// ---- Views Over Time: follows the same range tabs as the tables above
// (24h/7d/30d/365d/all), via /api/stats-series?range=... -- 24h gets
// hourly points from that endpoint, everything else daily. ----

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Manual Y-M-D(-HH) split rather than `new Date(key)` -- sidesteps the
// UTC-parse/local-format shift entirely instead of fighting it with
// getUTC* accessors everywhere a key gets displayed. Handles both an
// hourly key ("2026-09-16T14") and a daily one ("2026-09-16").
function fmtPoint(key) {
  const p = key.split('-');
  const label = MONTHS[parseInt(p[1], 10) - 1] + ' ' + parseInt(p[2], 10);
  if (p[2].indexOf('T') === -1) return label;
  const hh = parseInt(p[2].split('T')[1], 10);
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return h12 + (hh < 12 ? 'am' : 'pm');
}
// Tooltip label: the same plus the day of the week ("Tue, Oct 13" / "Tue 2pm"): traffic depends a lot on the weekday.
const WDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function fmtPointTip(key) {
  const p = key.split('-').map(function (x) { return parseInt(x, 10); });
  const wd = WDAYS[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()];
  return key.indexOf('T') === -1 ? wd + ', ' + fmtPoint(key) : wd + ' ' + fmtPoint(key);
}
function fmtDate(iso) {
  const p = iso.split('-');
  return MONTHS[parseInt(p[1], 10) - 1] + ' ' + parseInt(p[2], 10);
}
function mondayOf(iso) {
  const p = iso.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  const dow = d.getUTCDay(); // 0 = Sun
  d.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1));
  return d.toISOString().slice(0, 10);
}
function addDaysIso(iso, n) {
  const p = iso.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Same tick-picking logic as the sortable tables' bar-chart cousin on
// the mes.fm/stats snapshot artifact this page's daily/weekly chart was
// prototyped in -- walks up in whole steps until the top tick is >= max,
// so a value at the max is never scaled past 100% and drawn over its
// own label.
function niceTicks(max, targetCount) {
  const raw = max / (targetCount || 5);
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const norm = raw / mag;
  let step;
  if (norm < 1.5) step = 1 * mag;
  else if (norm < 3.5) step = 2 * mag;
  else if (norm < 7.5) step = 5 * mag;
  else step = 10 * mag;
  const ticks = [];
  let v = 0;
  while (v < max) { ticks.push(v); v += step; }
  ticks.push(Math.round(v));
  return ticks;
}

// series: [{ id, label, color, kind: 'total' | 'page', points: [{key, views, tipLabel?, partialLabel?}] }]
// (all series share the same keys). mode: 'lines' | 'stacked' (Combined is
// just one summed series fed in as 'lines').
const CH = { W: 640, H: 220, left: 34, right: 6, top: 10, bottom: 26 };
let tsCur = null; // what the hover handler reads

function renderLineChart(svg, ptsEl, series, mode) {
  const W = CH.W, H = CH.H, left = CH.left, right = CH.right, top = CH.top, bottom = CH.bottom;
  const innerW = W - left - right, innerH = H - top - bottom;
  const base = series[0].points;
  const n = base.length;
  const stacked = mode === 'stacked' && series.filter(function (x) { return x.kind === 'page'; }).length > 1;
  const stackSeries = series.filter(function (x) { return x.kind === 'page'; });

  let maxV = 0;
  series.forEach(function (x) { x.points.forEach(function (d) { if (d.views > maxV) maxV = d.views; }); });
  if (stacked) {
    for (let i = 0; i < n; i++) {
      const sum = stackSeries.reduce(function (acc, x) { return acc + x.points[i].views; }, 0);
      if (sum > maxV) maxV = sum;
    }
  }
  const ticks = niceTicks(maxV, 4);
  const topMax = ticks[ticks.length - 1] || 1;

  function xAt(i) { return left + (n === 1 ? 0 : (i / (n - 1)) * innerW); }
  function yAt(v) { return top + innerH - (v / topMax) * innerH; }

  const parts = ['<g>'];
  ticks.forEach(function (t) {
    const y = yAt(t);
    parts.push('<line class="ts-gridline" x1="' + left + '" x2="' + (W - right) + '" y1="' + y + '" y2="' + y + '"/>');
    parts.push('<text class="ts-axis-label" x="' + (left - 6) + '" y="' + (y + 2.5) + '" text-anchor="end">' + t.toLocaleString() + '</text>');
  });
  const xStep = Math.max(1, Math.ceil(n / 6));
  base.forEach(function (d, i) {
    if (i % xStep !== 0 && i !== n - 1) return;
    parts.push('<text class="ts-axis-label" x="' + xAt(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + fmtPoint(d.key) + '</text>');
  });

  function lineParts(x, withArea) {
    parts.push('<g class="ts-ser" data-id="' + escapeHtml(String(x.id)) + '">');
    const pts = x.points.map(function (d, i) { return xAt(i) + ',' + yAt(d.views); });
    const style = ' style="stroke:' + x.color + '"';
    if (withArea) {
      parts.push('<path class="ts-area" style="fill:' + x.color + '" d="M' + xAt(0) + ',' + (H - bottom) + ' L' + pts.join(' L') + ' L' + xAt(n - 1) + ',' + (H - bottom) + ' Z"/>');
    }
    // a series of whole days only ('With ads') has no unfinished last point
    if (x.whole) { parts.push(n > 1 ? '<path class="ts-line"' + style + ' d="M' + pts.join(' L') + '"/>' : '<circle class="ts-dot" style="stroke:' + x.color + '" cx="' + xAt(0) + '" cy="' + yAt(x.points[0].views) + '" r="3.5"/>'); parts.push('</g>'); return; }
    if (n > 2) parts.push('<path class="ts-line"' + style + ' d="M' + pts.slice(0, -1).join(' L') + '"/>');
    parts.push('<path class="ts-line partial"' + style + ' d="M' + pts.slice(-2).join(' L') + '"/>');
    parts.push('<circle class="ts-dot partial" style="stroke:' + x.color + '" cx="' + xAt(n - 1) + '" cy="' + yAt(x.points[n - 1].views) + '" r="3.5"/>');
    parts.push('</g>');
  }

  if (stacked) {
    const cum = new Array(n).fill(0);
    stackSeries.forEach(function (x) {
      const lower = cum.slice();
      for (let i = 0; i < n; i++) cum[i] += x.points[i].views;
      const upper = cum.map(function (v, i) { return xAt(i) + ',' + yAt(v); });
      const back = lower.map(function (v, i) { return xAt(i) + ',' + yAt(v); }).reverse();
      parts.push('<g class="ts-ser" data-id="' + escapeHtml(String(x.id)) + '"><path d="M' + upper.join(' L') + ' L' + back.join(' L') + ' Z" style="fill:' + x.color + ';opacity:0.55"/>');
      parts.push('<path class="ts-line" style="stroke:' + x.color + ';stroke-width:1.2" d="M' + upper.join(' L') + '"/></g>');
    });
    series.filter(function (x) { return x.kind === 'total'; }).forEach(function (x) { lineParts(x, false); });
  } else {
    series.forEach(function (x) { lineParts(x, series.length === 1); });
  }
  parts.push('</g>');
  svg.innerHTML = parts.join('');

  // One crosshair + shared tooltip for every series (pointer-driven, so it
  // works the same for 24 hourly points or 365 daily ones, and on touch).
  ptsEl.innerHTML = '<div class="ts-cross"></div><div class="ts-tip2"></div>';
  tsCur = { n: n, xAt: xAt, series: series, stacked: stacked, W: W, left: left, innerW: innerW, cross: ptsEl.firstChild, tip: ptsEl.lastChild };
}

function showTsHover(clientX) {
  const c = tsCur;
  if (!c) return;
  const rect = document.getElementById('tsChart').getBoundingClientRect();
  const vx = (clientX - rect.left) / rect.width * c.W;
  let i = c.n === 1 ? 0 : Math.round((vx - c.left) / c.innerW * (c.n - 1));
  i = Math.max(0, Math.min(c.n - 1, i));
  const pct = c.xAt(i) / c.W * 100;
  c.cross.style.display = 'block';
  c.cross.style.left = pct + '%';
  const d = c.series[0].points[i];
  let html = '<strong>' + escapeHtml(d.tipLabel || fmtPointTip(d.key)) + '</strong>' + (d.partialLabel ? escapeHtml(d.partialLabel) : (i === c.n - 1 && !c.series[0].whole ? ' (partial, so far)' : ''));
  c.series.forEach(function (x) {
    html += '<br><i style="background:' + x.color + '"></i>' + x.points[i].views.toLocaleString() + ' &middot; ' + escapeHtml(x.label);
  });
  const sv = c.series.filter(function (x) { return x.id === 'adall'; })[0], sa = c.series.filter(function (x) { return x.id === 'adon'; })[0];
  if (sv && sa && sv.points[i].views) html += '<br>' + Math.round(sa.points[i].views / sv.points[i].views * 100) + '% had ads';
  c.tip.innerHTML = html;
  c.tip.style.display = 'block';
  c.tip.style.top = '4px';
  if (pct > 55) { c.tip.style.left = ''; c.tip.style.right = (100 - pct) + '%'; c.tip.style.marginRight = '10px'; c.tip.style.marginLeft = ''; }
  else { c.tip.style.right = ''; c.tip.style.left = pct + '%'; c.tip.style.marginLeft = '10px'; c.tip.style.marginRight = ''; }
}
(function () {
  const wrap = document.getElementById('tsChart');
  wrap.addEventListener('pointermove', function (e) { showTsHover(e.clientX); });
  wrap.addEventListener('pointerdown', function (e) { showTsHover(e.clientX); });
  wrap.addEventListener('pointerleave', function () {
    if (!tsCur) return;
    tsCur.cross.style.display = 'none';
    tsCur.tip.style.display = 'none';
  });
})();

// Weekly is the same line chart as daily/hourly, just fed pre-aggregated
// points instead of raw ones -- a trend is a trend regardless of bucket
// size, and reusing renderLineChart means one chart implementation
// instead of two. Monday-start weeks, summed from whatever daily points
// were already fetched (no separate endpoint for a sum-of-sums).
function buildWeeklyPoints(data) {
  const buckets = {};
  const order = [];
  data.forEach(function (d) {
    const wk = mondayOf(d.key);
    if (!buckets[wk]) { buckets[wk] = { start: wk, views: 0, days: 0 }; order.push(wk); }
    buckets[wk].views += d.views;
    buckets[wk].days += 1;
  });
  return order.map(function (k) {
    const w = buckets[k];
    const endIso = addDaysIso(w.start, 6);
    const partial = w.days < 7;
    return {
      key: w.start,
      views: w.views,
      tipLabel: fmtDate(w.start) + '–' + fmtDate(endIso),
      partialLabel: partial ? ' (partial, ' + w.days + '/7 days tracked)' : ''
    };
  });
}

const tsNoteEl = document.getElementById('tsNote');
const tsSvgEl = document.getElementById('tsSvg');
const tsPtsEl = document.getElementById('tsPts');
const tsLegendEl = document.getElementById('tsLegend');
const tsBtnDaily = document.querySelector('#tsToggle [data-ts="daily"]');
const tsBtnWeekly = document.querySelector('#tsToggle [data-ts="weekly"]');
let tsRawPoints = []; // whatever was fetched: hourly or daily
let tsMode = 'daily';
let tsUnit = 'daily';
let showTotal = true; // Total stays on when pages are ticked; its legend chip hides it
let chartMode = 'lines'; // lines | stacked | combined
// What the Total line is split by: 'all', one device key (Total of just that
// device), 'devices' (a line per device) or 'sources' (a line per source; its
// buckets are fetched lazily, once per range).
let breakdown = 'all';
const hiddenSplit = new Set(); // split categories greyed out by clicking their chip
let splitTotal = false; // draw the overall total over a split
const sourceSeriesCache = {}; // range -> { bucketKey: { source: views } }
const countrySeriesCache = {}; // range -> { bucketKey: { CC: views } } (?by=country, loaded when a country is picked)
const COUNTRY_SPLIT_TOP = 6;
// 'Split by page': the range's N most viewed pages (from the Most Viewed Pages
// data) as their own lines, plus an "Others" line = total minus those pages.
const SPLIT_TOP_CHOICES = [3, 5, 10];
let splitTopN = 5;
try { const n = parseInt(localStorage.getItem('statsSplitTop'), 10); if (SPLIT_TOP_CHOICES.indexOf(n) !== -1) splitTopN = n; } catch (e) {}
const PAGE_SPLIT_COLORS = ['#2272c3', '#e8590c', '#2f9e44', '#9c36b5', '#d6336c', '#f08c00', '#0c8599', '#5f3dc4', '#c92a2a', '#5c940d'];
const OTHERS_COLOR = '#a0a8b2';
// 'With ads' (2026-12-23): AdSense's page views next to ours, from the password-protected /api/earnings?adshare=1. Only offered on a
// browser that has opened one of the private pages (mes-owner), and only asked for on a click, so no visitor ever sees a password box.
const adShareCache = {}; // range -> answer of ?adshare=1, or { error: true }
const AD_RANGE = { '7d': '7d', '30d': '30d', '365d': '365d', all: '365d' };
function adShareOffered() { try { return localStorage.getItem('mes-owner') === '1' && !document.body.classList.contains('awc'); } catch (e) { return false; } }
function adShareDays() { const a = adShareCache[currentRange]; return ((a && a.days) || []).filter(function (x) { return x.views != null && x.ads != null; }); }

function isSplit() { return (breakdown === 'ads' && adShareDays().length > 0) || breakdown === 'devices' || breakdown === 'sources' || breakdown === 'pages' || breakdown === 'countries'; }
function pickedCountry() { return breakdown.indexOf('cc:') === 0 ? breakdown.slice(3) : ''; }
function topCountryKeys() {
  return countryTotalsData.slice().sort(function (a, b) { return b.views - a.views; }).filter(function (r) { return r.country !== 'XX'; })
    .slice(0, COUNTRY_SPLIT_TOP).map(function (r) { return r.country; });
}
function setCountryFilter(cc) {
  breakdown = cc === 'all' ? 'all' : 'cc:' + cc;
  hiddenSplit.clear();
  renderTsChart();
  renderCountryTotals();
  if (cc !== 'all') ensureCountrySeries();
}
function topSplitKeys() {
  if (topPagesRange !== currentRange) return null;
  return topPagesData.slice().sort(function (a, b) { return b.views - a.views; }).slice(0, splitTopN).map(pageKey);
}
const tsBreakEl = document.getElementById('tsBreak');
let tsToken = 0;
// range -> { "site|path": { bucketKey: views } }; only pages not already
// here are requested, so ticking/unticking and switching Daily/Weekly cost nothing.
const pageSeriesCache = {};

function pickLabel(key) {
  const i = key.indexOf('|');
  const site = key.slice(0, i), path = key.slice(i + 1);
  return site === 'mes.fm' ? path : site + path;
}

function splitSeries(mode, agg) {
  if (breakdown === 'ads') {
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2272c3';
    return [['adall', 'All views', 'views', accent], ['adon', 'Views with ads', 'ads', '#2f9e44']].map(function (x) {
      return { id: x[0], kind: x[0] === 'adall' ? 'total' : 'page', whole: true, label: x[1], color: x[3], points: agg(adShareDays().map(function (p) { return { key: p.d, views: p[x[2]] }; })) };
    });
  }
  if (breakdown === 'pages') {
    const keys = topSplitKeys();
    const cache = pageSeriesCache[currentRange] || {};
    if (!keys || !keys.length || keys.some(function (k) { return !cache[k]; })) return [];
    const out = keys.map(function (k, i) {
      return { id: k, kind: 'page', label: pickLabel(k), color: PAGE_SPLIT_COLORS[i % PAGE_SPLIT_COLORS.length],
        points: agg(tsRawPoints.map(function (p) { return { key: p.key, views: cache[k][p.key] || 0 }; })) };
    });
    out.push({ id: 'others', kind: 'page', label: 'Others', color: OTHERS_COLOR,
      points: agg(tsRawPoints.map(function (p) {
        const top = keys.reduce(function (a, k) { return a + (cache[k][p.key] || 0); }, 0);
        return { key: p.key, views: Math.max(0, p.views - top) };
      })) });
    return out;
  }
  if (breakdown === 'countries') {
    const cc = countrySeriesCache[currentRange];
    if (!cc) return [];
    const keys = topCountryKeys();
    const colors = countryColors();
    const out = keys.map(function (k) {
      return { id: k, kind: 'page', label: countryName(k), color: colors[k], points: agg(tsRawPoints.map(function (p) { return { key: p.key, views: (cc[p.key] || {})[k] || 0 }; })) };
    });
    out.push({ id: 'others', kind: 'page', label: 'Other countries', color: COUNTRY_OTHER, points: agg(tsRawPoints.map(function (p) {
      const m = cc[p.key] || {};
      let sum = 0;
      Object.keys(m).forEach(function (c) { if (keys.indexOf(c) === -1) sum += m[c]; });
      return { key: p.key, views: sum };
    })) });
    return out.filter(function (x) { return x.points.some(function (p) { return p.views > 0; }); });
  }
  const isSrc = breakdown === 'sources';
  const cats = isSrc ? DEFAULT_SOURCES : DEFAULT_DEVICES;
  const labels = isSrc ? SOURCE_LABELS : DEVICE_LABELS;
  const colors = isSrc ? SOURCE_COLORS : DEVICE_COLORS;
  const srcCache = sourceSeriesCache[currentRange];
  if (isSrc && !srcCache) return [];
  const val = function (p, k) { return isSrc ? ((srcCache[p.key] || {})[k] || 0) : ((p.d || {})[k] || 0); };
  return cats.map(function (k) {
    return { id: k, kind: 'page', label: labels[k], color: colors[k], points: agg(tsRawPoints.map(function (p) { return { key: p.key, views: val(p, k) }; })) };
  }).filter(function (x) { return x.points.some(function (p) { return p.views > 0; }); });
}

function buildSeries(mode) {
  const out = [];
  const agg = function (pts) { return mode === 'weekly' ? buildWeeklyPoints(pts) : pts; };
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2272c3';

  if (isSplit()) {
    const all = splitSeries(mode, agg);
    if (breakdown === 'ads') { const on = all.filter(function (x) { return !hiddenSplit.has(x.id); }); return on.length ? on : all; }
    if (all.length) {
      let split = all.filter(function (x) { return !hiddenSplit.has(x.id); });
      if (splitTotal || !split.length) split = split.concat([{ id: 'total', kind: 'total', label: 'Total', color: accent, points: agg(tsRawPoints) }]);
      // the base (first) series must carry the x-axis keys either way
      return split;
    }
    // sources / page lines still loading: fall through to the plain total meanwhile
  }

  const cache = pageSeriesCache[currentRange] || {};
  const pagePts = picks.filter(function (k) { return cache[k]; }).map(function (k) {
    return { id: k, key: k, kind: 'page', label: pickLabel(k), color: colorFor(k),
      points: agg(tsRawPoints.map(function (p) { return { key: p.key, views: cache[k][p.key] || 0 }; })) };
  });
  if (showTotal || !pagePts.length) {
    const pc = pickedCountry();
    if (pc && countrySeriesCache[currentRange]) {
      const cc = countrySeriesCache[currentRange];
      out.push({ id: 'total', kind: 'total', label: 'Total · ' + countryName(pc), color: countryColors()[pc] || accent,
        points: agg(tsRawPoints.map(function (p) { return { key: p.key, views: (cc[p.key] || {})[pc] || 0 }; })) });
    } else if (DEFAULT_DEVICES.indexOf(breakdown) !== -1) {
      out.push({ id: 'total', kind: 'total', label: 'Total · ' + DEVICE_LABELS[breakdown], color: DEVICE_COLORS[breakdown] || accent,
        points: agg(tsRawPoints.map(function (p) { return { key: p.key, views: (p.d || {})[breakdown] || 0 }; })) });
    } else {
      out.push({ id: 'total', kind: 'total', label: 'Total', color: accent, points: agg(tsRawPoints) });
    }
  }
  if (chartMode === 'combined' && pagePts.length > 1) {
    out.push({ id: 'sel', kind: 'page', label: 'Selected pages (' + pagePts.length + ')', color: SERIES_COLORS[0],
      points: pagePts[0].points.map(function (d, i) {
        return { key: d.key, tipLabel: d.tipLabel, partialLabel: d.partialLabel, views: pagePts.reduce(function (acc, x) { return acc + x.points[i].views; }, 0) };
      }) });
  } else {
    pagePts.forEach(function (x) { out.push(x); });
  }
  return out;
}

const BREAK_BUTTONS = [['all', 'All'], ['desktop', 'Desktop'], ['mobile', 'Mobile'], ['tablet', 'Tablet'], ['tv', 'TV'], ['bot', 'Bots']];
function renderBreakRow() {
  const has = function (k) { return tsRawPoints.some(function (p) { return p.d && p.d[k] > 0; }); };
  const btn = function (attr, key, label, active, title) {
    return '<button type="button" class="ts-toggle-btn' + (active ? ' active' : '') + '" data-' + attr + '="' + key + '"' + (title ? ' title="' + title + '"' : '') + '>' + label + '</button>';
  };
  let html = '<div class="ts-grp">' + BREAK_BUTTONS.filter(function (b) { return b[0] === 'all' || ['desktop', 'mobile', 'tablet'].indexOf(b[0]) !== -1 || has(b[0]); })
    .map(function (b) { return btn('bk', b[0], b[1], breakdown === b[0]); }).join('') + '</div>';
  html += '<div class="ts-grp">' + btn('bk', 'devices', 'Split by device', breakdown === 'devices') + btn('bk', 'sources', 'Split by source', breakdown === 'sources', 'Loads the traffic-source history for this range') +
    btn('bk', 'pages', 'Split by page', breakdown === 'pages', 'The most viewed pages of this range as their own lines, plus Others') +
    btn('bk', 'countries', 'Split by country', breakdown === 'countries', 'The ' + COUNTRY_SPLIT_TOP + ' biggest countries of this range as their own lines, plus Other countries') +
    (adShareOffered() ? btn('bk', 'ads', 'With ads', breakdown === 'ads', 'How many views had ads (AdSense). Private: only shown in this browser') : '') + '</div>';
  if (countryTotalsData.length) {
    const pc = pickedCountry();
    const opts = countryTotalsData.slice().sort(function (a, b) { return b.views - a.views; }).map(function (r) {
      return '<option value="' + escapeHtml(r.country) + '" data-search="' + escapeHtml(r.country) + '"' + (pc === r.country ? ' selected' : '') + '>' + escapeHtml((countryFlag(r.country) ? countryFlag(r.country) + ' ' : '') + countryName(r.country)) + ' (' + compactNum(r.views) + ')</option>';
    }).join('');
    html += '<label class="ts-cc' + (pc ? ' on' : '') + '"><span>Country</span><select id="tsCountry" aria-label="Show only one country"><option value="all">All countries</option>' + opts + '</select></label>';
  }
  if (breakdown === 'pages') {
    html += '<div class="ts-grp" title="How many pages get their own line">' + SPLIT_TOP_CHOICES.map(function (n) { return btn('tn', n, 'Top ' + n, splitTopN === n); }).join('') + '</div>';
  }
  const split = isSplit();
  if (breakdown !== 'ads' && (picks.length > 1 || split)) {
    const modes = [['lines', 'Lines'], ['stacked', 'Stacked']];
    if (!split && picks.length > 1) modes.push(['combined', 'Combined']);
    html += '<span class="ts-sep"></span><div class="ts-grp">' + modes.map(function (m) {
      return btn('cm', m[0], m[1], (split && chartMode === 'combined' ? 'lines' : chartMode) === m[0]);
    }).join('') + '</div>';
  }
  tsBreakEl.innerHTML = html;
  const sel = document.getElementById('tsCountry');
  if (sel) sel.addEventListener('change', function () { setCountryFilter(sel.value); });
  /* site rule: a list of 10+ choices gets a search box (main_js/select-search.js) */
  if (sel && window.MESSelect && sel.options.length >= 10) MESSelect.enhance(sel, { placeholder: 'Search countries…', noun: 'countries' });
}

// The numbers line under the chart for 'With ads', and what they mean
const tsAdsEl = document.createElement('div');
tsAdsEl.className = 'ts-ads'; tsAdsEl.hidden = true;
tsNoteEl.parentNode.insertBefore(tsAdsEl, tsNoteEl);
function renderAdShare() {
  tsAdsEl.hidden = breakdown !== 'ads';
  if (tsAdsEl.hidden) return;
  const a = adShareCache[currentRange];
  if (currentRange === '24h') { tsAdsEl.innerHTML = '<p>AdSense has no hourly numbers. Pick 7 days or more to see how many views had ads.</p>'; return; }
  if (!a) { tsAdsEl.innerHTML = '<p>Loading the AdSense numbers&hellip;</p>'; return; }
  if (a.error || a.share == null) { tsAdsEl.innerHTML = '<p>' + (a.error ? 'The AdSense numbers could not be loaded just now.' : 'No day has both numbers yet.') + '</p>'; return; }
  const open = tsAdsEl.querySelector('details') && tsAdsEl.querySelector('details').open;
  const t = a.totals, ds = adShareDays();
  tsAdsEl.innerHTML = '<p><b class="ts-ads__n">' + a.share + '%</b> of views had ads: ' + t.ads.toLocaleString() + ' of ' + t.views.toLocaleString() + ' in ' + t.days + ' whole day' + (t.days === 1 ? '' : 's') + ' (' + fmtDate(ds[0].d) + ' to ' + fmtDate(ds[ds.length - 1].d) + ', today left out).</p>' +
    '<details' + (open ? ' open' : '') + '><summary>What this means</summary><p><b>All views</b> is our own count. <b>Views with ads</b> is Google AdSense’s count of mes.fm page views where its ad code ran. The rest had no ads: ad blockers, pages we keep free of ads, MES Premium, and visits that ended before the ad code loaded. The two are separate counters, and ' +
    (a.exactFrom ? 'before ' + fmtDate(a.exactFrom) + ' their days start at different hours (ours at midnight UTC, Google’s at midnight in Vancouver)' : 'their days start at different hours (ours at midnight UTC, Google’s at midnight in Vancouver)') +
    ', so one day can be off, even above 100%; a week or more is a fair picture. Only this browser shows it, because it has opened the private pages. More on <a href="/ads#ad-share">/ads</a>.</p></details>';
}
async function ensureAdShare() {
  const range = currentRange, r = AD_RANGE[range];
  if (!r || (adShareCache[range] && !adShareCache[range].error)) { renderTsChart(); return; }
  delete adShareCache[range]; renderAdShare();
  try {
    const res = await fetch('/api/earnings?adshare=1&range=' + r, { cache: 'no-store' });
    if (!res.ok) throw new Error('bad response');
    adShareCache[range] = await res.json();
  } catch (e) { adShareCache[range] = { error: true }; }
  if (range === currentRange && breakdown === 'ads') renderTsChart();
}

async function ensureCountrySeries() {
  const range = currentRange;
  if (countrySeriesCache[range]) { renderTsChart(); return; }
  tsNoteEl.textContent = 'Loading countries…';
  try {
    const res = await fetch('/api/stats-series?range=' + encodeURIComponent(range) + '&by=country');
    if (!res.ok) throw new Error('bad response');
    const data = await res.json();
    const map = {};
    (data.points || []).forEach(function (p) { map[p.key] = p.c || {}; });
    countrySeriesCache[range] = map;
  } catch (e) {
    breakdown = 'all';
    renderTsChart();
    renderCountryTotals();
    tsNoteEl.textContent = 'Country history is temporarily unavailable.';
    return;
  }
  if (range === currentRange) renderTsChart();
}

// Sources are separate buckets, so they're fetched only when asked for
// (one API call, one Redis command per bucket), then cached for the range.
async function ensureSourceSeries() {
  const range = currentRange;
  if (sourceSeriesCache[range]) return;
  tsNoteEl.textContent = 'Loading traffic sources…';
  try {
    const res = await fetch('/api/stats-series?range=' + encodeURIComponent(range) + '&by=source');
    if (!res.ok) throw new Error('bad response');
    const data = await res.json();
    const map = {};
    (data.points || []).forEach(function (p) { map[p.key] = p.s || {}; });
    sourceSeriesCache[range] = map;
  } catch (e) {
    breakdown = 'all';
    renderTsChart();
    tsNoteEl.textContent = 'Traffic-source history is temporarily unavailable.';
    return;
  }
  if (range === currentRange) renderTsChart();
}

// Page lines for the split share pageSeriesCache with the ticked pages, so
// only pages not loaded yet for this range are requested (the API takes 8 a call).
async function ensureTopPageSeries() {
  const range = currentRange;
  const keys = topSplitKeys();
  if (!keys || !tsRawPoints.length) return; // the other loader calls back in when it finishes
  const cache = pageSeriesCache[range] || (pageSeriesCache[range] = {});
  const need = keys.filter(function (k) { return !cache[k]; });
  if (!need.length) { renderTsChart(); return; }
  tsNoteEl.textContent = 'Loading page lines…';
  try {
    for (let i = 0; i < need.length; i += 8) {
      const chunk = need.slice(i, i + 8);
      const res = await fetch('/api/stats-series?range=' + encodeURIComponent(range) + '&pages=' + encodeURIComponent(chunk.join(',')));
      if (!res.ok) throw new Error('bad response');
      const data = await res.json();
      chunk.forEach(function (k) { cache[k] = (data.series && data.series[k]) || {}; });
    }
  } catch (e) {
    if (range === currentRange) tsNoteEl.textContent = 'Page lines are temporarily unavailable.';
    return;
  }
  if (range === currentRange && breakdown === 'pages') renderTsChart();
}

tsBreakEl.addEventListener('click', function (e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.bk) {
    breakdown = b.dataset.bk;
    renderTsChart();
    if (breakdown === 'sources') ensureSourceSeries();
    if (breakdown === 'pages') ensureTopPageSeries();
    if (breakdown === 'countries') ensureCountrySeries();
    if (breakdown === 'ads') { hiddenSplit.clear(); ensureAdShare(); }
    renderCountryTotals();
  } else if (b.dataset.tn) {
    splitTopN = parseInt(b.dataset.tn, 10);
    try { localStorage.setItem('statsSplitTop', String(splitTopN)); } catch (e) {}
    hiddenSplit.clear();
    renderTsChart();
    ensureTopPageSeries();
  } else if (b.dataset.cm) {
    chartMode = b.dataset.cm;
    renderTsChart();
  }
});

function renderLegend() {
  if (isSplit()) {
    const parts = splitSeries('daily', function (pts) { return pts; });
    tsLegendEl.hidden = !parts.length;
    const nothingHidden = !parts.some(function (x) { return hiddenSplit.has(x.id); });
    const ads = breakdown === 'ads';
    let html = ads ? '' : '<button type="button" class="ts-chip' + (nothingHidden && !splitTotal ? '' : ' off') + '" data-sp="all" title="Show every category"><span>All</span></button>';
    html += parts.map(function (x) {
      const t = x.points.reduce(function (a, p) { return a + p.views; }, 0);
      return '<button type="button" class="ts-chip' + (hiddenSplit.has(x.id) ? ' off' : '') + '" data-sp="' + x.id + '" title="Click to show / hide · shift-click to show only this"><i style="background:' + x.color + '"></i><span>' + escapeHtml(x.label) + '</span><b>' + compactNum(t) + '</b></button>';
    }).join('');
    if (!ads) html += '<button type="button" class="ts-chip' + (splitTotal ? '' : ' off') + '" data-sp="total" title="Overlay the overall total"><i style="background:' + (getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2272c3') + '"></i><span>Total</span></button>';
    tsLegendEl.innerHTML = html;
    return;
  }
  if (!picks.length) { tsLegendEl.hidden = true; tsLegendEl.innerHTML = ''; return; }
  tsLegendEl.hidden = false;
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2272c3';
  let html = '<button type="button" class="ts-chip' + (showTotal ? '' : ' off') + '" data-total="1" title="Show / hide the site total"><i style="background:' + accent + '"></i><span>Total</span></button>';
  picks.forEach(function (k) {
    html += '<button type="button" class="ts-chip" data-remove="' + escapeHtml(k) + '" title="Remove from chart"><i style="background:' + colorFor(k) + '"></i><span>' + escapeHtml(pickLabel(k)) + '</span><b>&times;</b></button>';
  });
  html += '<button type="button" class="ts-clear" data-clear="1">Clear</button><span class="ts-sep"></span>';
  tsLegendEl.innerHTML = html;
}

// Days and hours are counted in UTC (api/_bucket-keys.js), so the dashed
// "today" point is complete at the next UTC midnight; show that as a
// countdown plus the viewer's own local clock time, refreshed each minute.
function periodEndsText(unit) {
  const now = new Date();
  const end = unit === 'hourly'
    ? new Date(Math.floor(now.getTime() / 3600000) * 3600000 + 3600000)
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const mins = Math.max(1, Math.ceil((end - now) / 60000));
  const left = mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min';
  let at = '';
  try { at = end.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { /* ignore */ }
  let text = ': ' + (unit === 'hourly' ? 'this hour' : 'today') + ' is complete in ' + left + (at ? ' (' + at + ' your time' + (unit === 'hourly' ? '' : ', midnight UTC') + ')' : '');
  if (unit === 'hourly') {   // the 24-hour view also says when the stats day (UTC) is done, since the Daily views count that whole day
    const dayEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)), dm = Math.max(1, Math.ceil((dayEnd - now) / 60000));
    let dat = '';
    try { dat = dayEnd.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { /* ignore */ }
    text += '; the stats day (midnight to midnight UTC) is done in ' + (dm >= 60 ? Math.floor(dm / 60) + ' h ' + (dm % 60) + ' min' : dm + ' min') + (dat ? ' (' + dat + ' your time)' : '');
  }
  return text;
}
setInterval(function () { if (typeof renderTsChart === 'function' && tsRawPoints && tsRawPoints.length) renderTsChart(); }, 60000);

// Weekly reuses the exact same line chart as daily/hourly, just fed
// buildWeeklyPoints(...) instead -- no refetch, just a
// re-aggregate-and-redraw of what's already in hand.
function renderTsChart() {
  const mode = tsUnit === 'hourly' ? 'daily' : tsMode; // no weekly view for a single day
  tsBtnDaily.classList.toggle('active', mode === 'daily');
  tsBtnWeekly.classList.toggle('active', mode === 'weekly');
  if (!tsRawPoints.length) return;
  renderBreakRow();
  renderLegend();
  renderAdShare();
  const split = isSplit();
  renderLineChart(tsSvgEl, tsPtsEl, buildSeries(mode), split && chartMode === 'combined' ? 'lines' : chartMode);

  const rangeDesc = currentRange === 'all' ? 'all tracked history' : ('the past ' + RANGE_LABELS[currentRange]);
  let note;
  if (mode === 'weekly') {
    note = 'Monday-start weeks, summed from ' + rangeDesc + '. The first and most recent week are marked partial where fewer than 7 tracked days fall inside them.';
  } else {
    const unitWord = tsUnit === 'hourly' ? 'Hourly' : 'Daily';
    const partialWord = tsUnit === 'hourly' ? 'the current hour' : 'today';
    note = unitWord + ' totals for ' + rangeDesc + '. The dashed segment is ' + partialWord + ', still filling in' + periodEndsText(tsUnit) + '.';
  }
  if (breakdown === 'ads' && isSplit()) note = (mode === 'weekly' ? 'Monday-start weeks' : 'Daily totals') + ', whole days only' + (currentRange === 'all' ? ' (the last 365 days)' : '') + '.';
  if (breakdown === 'devices') note += ' One line per device type.';
  else if (breakdown === 'sources') note += ' One line per traffic source.';
  else if (breakdown === 'countries') note += ' One line for each of the ' + COUNTRY_SPLIT_TOP + ' biggest countries of this range; countries are counted from ' + fmtDate(countriesSince) + '.';
  else if (pickedCountry()) note += ' The Total line counts views from ' + countryName(pickedCountry()) + ' only (counted from ' + fmtDate(countriesSince) + '); ticked pages always show every country.';
  else if (breakdown === 'pages') note += ' One line for each of the ' + splitTopN + ' most viewed pages of this range; Others = every other page.';
  else if (DEFAULT_DEVICES.indexOf(breakdown) !== -1) note += ' The Total line counts ' + DEVICE_LABELS[breakdown].toLowerCase() + ' views only; ticked pages always show all devices.';
  if (!picks.length && breakdown === 'all') note += ' Tick the boxes in Most Viewed Pages to chart individual pages.';
  else if (picks.length && isSplit()) note += ' Ticked pages are hidden while a split is active.';
  tsNoteEl.textContent = note;
}

// Fetches series for ticked pages not cached for this range yet (one API
// call, one Redis command per time bucket), then redraws.
async function ensurePickSeries() {
  const cache = pageSeriesCache[currentRange] || (pageSeriesCache[currentRange] = {});
  const need = picks.filter(function (k) { return !cache[k]; });
  if (!need.length || !tsRawPoints.length) { renderTsChart(); return; }
  const token = ++tsToken;
  const range = currentRange;
  tsNoteEl.textContent = 'Loading page lines…';
  try {
    const res = await fetch('/api/stats-series?range=' + encodeURIComponent(range) + '&pages=' + encodeURIComponent(need.join(',')));
    if (!res.ok) throw new Error('bad response');
    const data = await res.json();
    need.forEach(function (k) { pageSeriesCache[range][k] = (data.series && data.series[k]) || {}; });
  } catch (e) {
    if (token === tsToken) tsNoteEl.textContent = 'Page lines are temporarily unavailable.';
    return;
  }
  if (token === tsToken && range === currentRange) renderTsChart();
}

function refreshPickBoxes() {
  document.querySelectorAll('.pg-pick').forEach(function (box) {
    const k = box.dataset.pageKey;
    const on = picks.indexOf(k) !== -1;
    box.checked = on;
    box.style.accentColor = on ? colorFor(k) : '';
    box.disabled = !on && picks.length >= MAX_PICKS;
  });
}

function setPick(key, on) {
  const i = picks.indexOf(key);
  if (on && i === -1 && picks.length < MAX_PICKS) {
    colorFor(key);
    picks.push(key);
  } else if (!on && i !== -1) {
    picks.splice(i, 1);
    delete pickColors[key];
  }
  savePicks();
  refreshPickBoxes();
  ensurePickSeries();
}

document.getElementById('topPagesBody').addEventListener('change', function (e) {
  const box = e.target.closest('.pg-pick');
  if (box) setPick(box.dataset.pageKey, box.checked);
});

function splitChip(chip, dbl) {
  const k = chip.dataset.sp;
  if (k === 'all') { hiddenSplit.clear(); splitTotal = false; }
  else if (k === 'total') { splitTotal = !splitTotal; }
  else if (dbl) {
    // solo (shift-click): hide every other category; shift-click the soloed one again to restore all
    const others = [];
    tsLegendEl.querySelectorAll('[data-sp]').forEach(function (b) {
      const o = b.dataset.sp;
      if (o !== 'all' && o !== 'total' && o !== k) others.push(o);
    });
    const alreadySolo = !hiddenSplit.has(k) && others.every(function (o) { return hiddenSplit.has(o); });
    hiddenSplit.clear();
    if (!alreadySolo) others.forEach(function (o) { hiddenSplit.add(o); });
  } else if (hiddenSplit.has(k)) hiddenSplit.delete(k);
  else hiddenSplit.add(k);
  renderTsChart();
}
// Hover a legend chip = that line stands out and the others fade (like /installs). Stacked areas keep their order;
// plain lines move to the front while hot so they are not hidden under the others.
function tsHot(id) {
  const g = tsSvgEl.querySelector('g');
  tsSvgEl.classList.toggle('ts-hasHot', !!id);
  tsSvgEl.querySelectorAll('.ts-ser').forEach(function (el) {
    const on = !!id && el.getAttribute('data-id') === id;
    el.classList.toggle('ts-hot', on);
    if (on && g && !tsCur.stacked) g.appendChild(el);
  });
}
function chipId(b) {
  if (!b || b.classList.contains('off')) return '';
  if (b.dataset.sp && b.dataset.sp !== 'all') return b.dataset.sp;
  if (b.dataset.remove) return b.dataset.remove;
  if (b.dataset.total) return 'total';
  return '';
}
tsLegendEl.addEventListener('mouseover', function (e) { tsHot(chipId(e.target.closest('button'))); });
tsLegendEl.addEventListener('mouseleave', function () { tsHot(''); });
tsLegendEl.addEventListener('focusin', function (e) { tsHot(chipId(e.target.closest('button'))); });
tsLegendEl.addEventListener('focusout', function () { tsHot(''); });
tsLegendEl.addEventListener('click', function (e) {
  const chip = e.target.closest('button');
  if (!chip) return;
  if (chip.dataset.sp) { splitChip(chip, e.shiftKey || e.metaKey || e.ctrlKey); return; }
  if (chip.dataset.total) { showTotal = !showTotal; renderTsChart(); return; }
  if (chip.dataset.remove) { setPick(chip.dataset.remove, false); return; }
  if (chip.dataset.clear) {
    picks.slice().forEach(function (k) { delete pickColors[k]; });
    picks = []; showTotal = true; savePicks(); refreshPickBoxes(); renderTsChart(); return;
  }
});

// A single 24h range has no meaningful "week" to bucket into, so the
// Weekly button is hidden rather than shown-but-empty for it, and the
// Daily button relabels to Hourly since that's what it's actually
// showing then.
document.getElementById('tsToggle').addEventListener('click', function (e) {
  const btn = e.target.closest('.ts-toggle-btn');
  if (!btn || btn.style.display === 'none') return;
  tsMode = btn.dataset.ts;
  renderTsChart();
});

async function loadTimeSeries() {
  tsNoteEl.textContent = 'Loading…';
  try {
    const res = await fetch('/api/stats-series?range=' + encodeURIComponent(currentRange));
    if (!res.ok) throw new Error('bad response');
    const data = await res.json();
    let points = data.points || [];
    tsUnit = data.unit || 'daily';
    tsBtnDaily.textContent = tsUnit === 'hourly' ? 'Hourly' : 'Daily';
    tsBtnWeekly.style.display = tsUnit === 'hourly' ? 'none' : '';
    tsMode = 'daily'; // reset on every range switch/reload

    // Drop a leading run of true zeros -- points from before
    // device/source tracking (and this series) existed, not a real
    // zero-traffic stretch.
    const firstNonZero = points.findIndex(function (p) { return p.views > 0; });
    if (firstNonZero > 0) points = points.slice(firstNonZero);
    tsRawPoints = points;

    if (!points.length) {
      tsNoteEl.textContent = 'No data yet for ' + RANGE_LABELS[currentRange] + '.';
      return;
    }

    renderTsChart();
    ensurePickSeries();
    if (breakdown === 'sources') ensureSourceSeries();
    if (breakdown === 'pages') ensureTopPageSeries();
    if (breakdown === 'countries' || pickedCountry()) ensureCountrySeries();
    if (breakdown === 'ads') ensureAdShare();
  } catch (e) {
    tsNoteEl.textContent = 'Views-over-time data is temporarily unavailable.';
  }
}

loadTimeSeries();

// Wide / Theater: widens the whole stats card so the chart and the Most Viewed Pages
// table have more room. One shared state, controlled from either section's buttons
// (both pairs stay in sync). Not persisted.
let statsView = 'default';
const viewBtns = document.querySelectorAll('[data-view-toggle] .view-btn');
function applyStatsView() {
  document.body.classList.toggle('stats-wide', statsView === 'wide');
  document.body.classList.toggle('stats-theater', statsView === 'theater');
  viewBtns.forEach(function (btn) {
    const isActive = btn.dataset.view === statsView;
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    btn.textContent = isActive ? 'Default view' : (btn.dataset.view === 'wide' ? 'Wide view' : 'Theater view');
  });
}
viewBtns.forEach(function (btn) {
  btn.addEventListener('click', function () {
    statsView = statsView === btn.dataset.view ? 'default' : btn.dataset.view;
    applyStatsView();
  });
});
