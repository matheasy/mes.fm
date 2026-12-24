// Air quality for api/weather.js?air=1: the Finnish Meteorological Institute's worldwide SILAM forecast (FMI open data, CC BY 4.0: pages with ads are
// fine, the credit is required), one point at a time as CSV from FMI's own THREDDS server. No DOM, no network here. Tests: node tool_apps_src/weather-tests.js
const BASE = 'https://thredds.silam.fmi.fi/thredds/ncss/grid/silam_glob_v6_1_sfc/silam_glob_v6_1_sfc_best.ncd';
const VARS = ['cnc_PM2_5', 'cnc_PM10', 'vmr_O3_gas', 'vmr_NO2_gas', 'air_dens', 'AQI'];
const HR = 36e5, STEP = 0.2;   // the model's grid is 0.2 degrees, so neighbours share one answer

// the grid cell for a place; the model stops short of the poles
function cell(lat, lon) {
  const r = (x) => Math.round(Math.round(x / STEP) * STEP * 10) / 10 || 0;
  let o = r(lon); if (o > 179.8) o = -180;
  return { lat: Math.max(-89.6, Math.min(89.6, r(lat))), lon: o, key: r(lat).toFixed(1) + ',' + o.toFixed(1) };
}
const iso = (ms) => new Date(ms).toISOString().slice(0, 13) + ':00:00Z';
// the last 24 hours up to now: the US index is about 24-hour (fine dust) and 8-hour (ozone) averages, not one moment
function url(c, now) {
  const h = Math.floor(now / HR) * HR;
  return BASE + '?' + VARS.map((v) => 'var=' + v).join('&') + '&latitude=' + c.lat + '&longitude=' + c.lon + '&time_start=' + iso(h - 23 * HR) + '&time_end=' + iso(h) + '&accept=csv';
}
function parse(csv) {
  const L = String(csv || '').trim().split(/\r?\n/), head = (L.shift() || '').split(',').map((x) => x.replace(/\[.*$/, ''));
  const at = VARS.map((v) => head.indexOf(v)); if (head[0] !== 'time' || at.some((i) => i < 0)) throw new Error('not the expected table');
  return L.map((l) => {
    const c = l.split(','), v = at.map((i) => { const x = parseFloat(c[i]); return isFinite(x) && x >= 0 ? x : null; }), t = Date.parse(c[0]); if (!isFinite(t)) return null;
    return { t, pm25: v[0] == null ? null : v[0] * 1e9, pm10: v[1] == null ? null : v[1] * 1e9, o3: v[2] == null ? null : v[2] * 1e9, no2: v[3] == null ? null : v[3] * 1e9, dens: v[4], eu: v[5] };   // ug/m3, ug/m3, ppb, ppb
  }).filter(Boolean).sort((a, b) => a.t - b.t);
}
// US EPA index: Table 2 of 40 CFR part 58 appendix G (as amended 2024), [low conc, high conc, low index, high index]; inputs cut to the listed decimals
const BP = {
  pm25: [1, [[0, 9, 0, 50], [9.1, 35.4, 51, 100], [35.5, 55.4, 101, 150], [55.5, 125.4, 151, 200], [125.5, 225.4, 201, 300], [225.5, 325.4, 301, 500]]],
  pm10: [0, [[0, 54, 0, 50], [55, 154, 51, 100], [155, 254, 101, 150], [255, 354, 151, 200], [355, 424, 201, 300], [425, 604, 301, 500]]],
  o3: [0, [[0, 54, 0, 50], [55, 70, 51, 100], [71, 85, 101, 150], [86, 105, 151, 200], [106, 200, 201, 300]]],
  no2: [0, [[0, 53, 0, 50], [54, 100, 51, 100], [101, 360, 101, 150], [361, 649, 151, 200], [650, 1249, 201, 300], [1250, 2049, 301, 500]]],
};
function sub(kind, conc) {
  if (conc == null) return null; const k = Math.pow(10, BP[kind][0]), c = Math.floor(conc * k + 1e-6) / k, T = BP[kind][1];
  const b = T.find((x) => c <= x[1]); if (!b) return kind === 'o3' ? 300 : 500;
  return Math.round((b[3] - b[2]) / (b[1] - b[0]) * (c - b[0]) + b[2]);
}
function mean(rows, key, n) { const v = rows.slice(-n).map((r) => r[key]).filter((x) => x != null); return v.length >= n * 0.75 ? v.reduce((a, b) => a + b, 0) / v.length : null; }
// -> { t, us, eu (1 good ... 6 extremely poor, the model's own hourly European index), pm25, pm10, o3, no2 (all ug/m3 now), from: the part that sets the US index }
function summary(rows) {
  if (!rows.length) throw new Error('no air data'); const z = rows[rows.length - 1];
  const parts = { pm25: sub('pm25', mean(rows, 'pm25', 24)), pm10: sub('pm10', mean(rows, 'pm10', 24)), o3: sub('o3', mean(rows, 'o3', 8)), no2: sub('no2', z.no2) };
  let us = null, from = null; Object.keys(parts).forEach((k) => { if (parts[k] != null && (us == null || parts[k] > us)) { us = parts[k]; from = k; } });
  const gas = (ppb, M) => (ppb == null || z.dens == null ? null : ppb * z.dens / 0.0289647 * M);   // ppb -> ug/m3 with the model's own air density; M in kg/mol
  const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
  if (us == null) throw new Error('no air data');
  return { t: z.t, us, from, eu: z.eu == null ? null : Math.min(6, Math.max(1, Math.round(z.eu))), pm25: r1(z.pm25), pm10: r1(z.pm10), o3: r1(gas(z.o3, 0.048)), no2: r1(gas(z.no2, 0.046006)) };
}
module.exports = { cell, url, parse, sub, summary, STEP };
