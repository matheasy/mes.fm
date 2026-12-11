/**
 * Extra first-Friday jobs on mes.fm/strategy (2026-12-11):
 *  - Trading bots check (every first Friday of the month): the AI Trading wallet (/ai-trading) and MikeFA (/mfa).
 *    One saved row per bot per month: value then + a note.
 *  - Sky snapshot (first Friday of each quarter): Sun, Moon and planets by zodiac sign, Moon phase, which
 *    planets are retrograde, saved next to the portfolio total of that day, for spotting (woo-woo) patterns.
 * Pure: used by the page and /api/strategy.
 */

export type BotId = 'ai' | 'mfa';
export const BOTS: { id: BotId; name: string; page: string; api: string }[] = [
  { id: 'ai', name: 'AI trading', page: 'https://mes.fm/ai-trading', api: '/finance/ai/api' },
  { id: 'mfa', name: 'MikeFA trading', page: 'https://mes.fm/mfa', api: '/finance/mfa/api' },
];

export interface BotCheck {
  at: string;
  /** wallet value when checked, USD */
  usd?: number;
  /** 'good' = running fine, 'watch' = something to keep an eye on, 'stop' = stop / fix it */
  verdict?: 'good' | 'watch' | 'stop';
  note?: string;
}
/** month key ("2026-12-04" = that month's first Friday) -> bot -> check */
export type BotChecks = Record<string, Partial<Record<BotId, BotCheck>>>;

export const BOT_QUESTIONS = [
  'Still trading? Last trade date looks recent',
  'Value vs last month: up or down, and by how much',
  'Anything stuck, errors, or a token you do not recognise',
  'Fees and gas eating the gains?',
  'Keep it running, top it up, or take profit to SOV',
];

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e10 ? v : undefined);

export function normalizeBots(raw: unknown): BotChecks {
  const out: BotChecks = {};
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  for (const m of Object.keys(r).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().reverse().slice(0, 60)) {
    const row = r[m];
    if (!row || typeof row !== 'object') continue;
    const o: Partial<Record<BotId, BotCheck>> = {};
    for (const b of BOTS) {
      const c = (row as Record<string, unknown>)[b.id];
      if (!c || typeof c !== 'object') continue;
      const x = c as Record<string, unknown>;
      const at = str(x.at, 40);
      if (!at) continue;
      const v = x.verdict === 'good' || x.verdict === 'watch' || x.verdict === 'stop' ? x.verdict : undefined;
      o[b.id] = { at, usd: num(x.usd), verdict: v, note: str(x.note, 1000) || undefined };
    }
    if (Object.keys(o).length) out[m] = o;
  }
  return out;
}

/** value change over the last `days` from a history list (timestamp, totalValueUsd), or null */
export function changeOver(points: { timestamp: string; totalValueUsd: number }[], days: number, nowUsd: number | null): { usd: number; pct: number | null } | null {
  if (!points.length || nowUsd == null) return null;
  const cut = Date.now() - days * 86_400_000;
  let base: number | null = null;
  for (const p of points) {
    const t = Date.parse(p.timestamp);
    if (!Number.isFinite(t)) continue;
    if (t <= cut) base = p.totalValueUsd;
    else break;
  }
  if (base == null) return null;
  return { usd: nowUsd - base, pct: base > 0 ? (nowUsd - base) / base : null };
}

/* ------------------------------------------------------------------ sky */

export const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
export const SIGN_GLYPH = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
export const SKY_BODIES = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'] as const;
export type SkyBody = (typeof SKY_BODIES)[number];

export interface SkyPos {
  b: SkyBody;
  /** ecliptic longitude of date, degrees 0-360 */
  lon: number;
  retro?: boolean;
}
export interface SkySnap {
  id: string;
  /** local day it was taken */
  date: string;
  at: string;
  pos: SkyPos[];
  /** Moon phase angle 0-360 (0 new, 180 full) and lit fraction 0-1 */
  phase: number;
  lit: number;
  /** portfolio total that day, USD, and the market-mood score if known */
  totalUsd?: number;
  mood?: number;
  note?: string;
}

export const signOf = (lon: number) => Math.floor((((lon % 360) + 360) % 360) / 30);
export const degInSign = (lon: number) => (((lon % 360) + 360) % 360) % 30;
export function phaseName(angle: number): string {
  const a = ((angle % 360) + 360) % 360;
  if (a < 11.25 || a >= 348.75) return 'New Moon';
  if (a < 78.75) return 'Waxing crescent';
  if (a < 101.25) return 'First quarter';
  if (a < 168.75) return 'Waxing gibbous';
  if (a < 191.25) return 'Full Moon';
  if (a < 258.75) return 'Waning gibbous';
  if (a < 281.25) return 'Last quarter';
  return 'Waning crescent';
}
/** "Sun 19° Sagittarius" */
export const posText = (p: SkyPos) => `${p.b} ${Math.floor(degInSign(p.lon))}° ${SIGNS[signOf(p.lon)]}${p.retro ? ' ℞' : ''}`;

/** Western-zodiac element of a sign */
export const ELEMENT = ['Fire', 'Earth', 'Air', 'Water'] as const;
export const elementOf = (sign: number) => ELEMENT[sign % 4]!;

export function normalizeSky(raw: unknown): SkySnap[] {
  const out: SkySnap[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const id = str(o.id, 40).replace(/[^\w-]/g, '');
    const date = str(o.date, 10);
    if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const pos: SkyPos[] = [];
    for (const p of Array.isArray(o.pos) ? o.pos : []) {
      if (!p || typeof p !== 'object') continue;
      const q = p as Record<string, unknown>;
      const b = SKY_BODIES.find((n) => n === q.b);
      const lon = num(q.lon);
      if (!b || lon == null) continue;
      pos.push(q.retro === true ? { b, lon: ((lon % 360) + 360) % 360, retro: true } : { b, lon: ((lon % 360) + 360) % 360 });
    }
    if (!pos.length) continue;
    out.push({ id, date, at: str(o.at, 40) || date, pos, phase: num(o.phase) ?? 0, lit: Math.min(1, Math.max(0, num(o.lit) ?? 0)), totalUsd: num(o.totalUsd), mood: num(o.mood), note: str(o.note, 1000) || undefined });
    if (out.length >= 200) break;
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Astronomy Engine (the copy mes.fm/moon ships), loaded on demand in the browser */
interface AstroLib {
  MakeTime(d: Date): unknown;
  GeoVector(body: string, t: unknown, aberration: boolean): unknown;
  Ecliptic(v: unknown): { elon: number };
  SunPosition(t: unknown): { elon: number };
  MoonPhase(t: unknown): number;
  Illumination(body: string, t: unknown): { phase_fraction: number };
}

/** Works out where everything is at `when`, using the Astronomy Engine global */
export function skyNow(A: AstroLib, when: Date): Pick<SkySnap, 'pos' | 'phase' | 'lit'> {
  const lonAt = (b: SkyBody, d: Date) => {
    const t = A.MakeTime(d);
    return b === 'Sun' ? A.SunPosition(t).elon : A.Ecliptic(A.GeoVector(b, t, true)).elon;
  };
  const next = new Date(when.getTime() + 86_400_000);
  const pos = SKY_BODIES.map((b) => {
    const lon = lonAt(b, when);
    let d = lonAt(b, next) - lon;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return b !== 'Sun' && b !== 'Moon' && d < 0 ? { b, lon, retro: true } : { b, lon };
  });
  const t = A.MakeTime(when);
  return { pos, phase: A.MoonPhase(t), lit: A.Illumination('Moon', t).phase_fraction };
}

export const ASTRO_URL = 'https://mes.fm/moon/js/astronomy.browser.min.js';
