/* MES Moon phase: the phase name and the little phase picture, shared by mes.fm/moon (moon-dash.js) and mes.fm/weather.
 * window.MESMoonPhase = { name(lit 0..1, waxing), svg(lit, waxing, size in px), now(Astronomy, date) }.
 * Named by the lit part + waxing / waning, so "quarter" only shows within about half a day of the real event.
 * Also runs in node: tool_apps_src/weather-tests.js. */
(function (root) {
  'use strict';
  function name(f, wax) {
    if (f <= 0.01) return 'New Moon'; if (f >= 0.99) return 'Full Moon';
    if (Math.abs(f - 0.5) <= 0.04) return wax ? 'First Quarter' : 'Last Quarter';
    return f < 0.5 ? (wax ? 'Waxing Crescent' : 'Waning Crescent') : (wax ? 'Waxing Gibbous' : 'Waning Gibbous');
  }
  function svg(frac, wax, S) {
    var r = S / 2 - 1, c = S / 2, k = 2 * Math.min(0.9999, Math.max(0.0001, frac)) - 1, rx = Math.abs(k) * r, sw = wax ? 0 : 1, tw = k > 0 ? 1 - sw : sw;
    return '<svg viewBox="0 0 ' + S + ' ' + S + '" width="' + S + '" height="' + S + '"><circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="#eef1f5"/>' +
      '<path d="M ' + c + ' ' + (c - r) + ' A ' + r + ' ' + r + ' 0 0 ' + sw + ' ' + c + ' ' + (c + r) + ' A ' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + tw + ' ' + c + ' ' + (c - r) + ' Z" fill="#2b3140"/>' +
      '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="rgba(128,128,128,.5)"/></svg>';
  }
  // {lit, wax, name, full: date of the next full Moon, new: date of the next new Moon} from Astronomy Engine
  function now(A, date) {
    var lit = A.Illumination(A.Body.Moon, date).phase_fraction, wax = A.MoonPhase(date) < 180;
    function next(deg) { try { var r = A.SearchMoonPhase(deg, date, 32); return r ? r.date : null; } catch (e) { return null; } }
    return { lit: lit, wax: wax, name: name(lit, wax), full: next(180), 'new': next(0) };
  }
  var api = { name: name, svg: svg, now: now };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MESMoonPhase = api;
})(typeof window !== 'undefined' ? window : globalThis);
