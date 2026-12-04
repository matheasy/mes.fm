/**
 * The first-Friday chores list on mes.fm/strategy (2026-12-04): claim rewards, check wallets, ...
 * Each item = a label, an optional link and a note that stays; ticks are kept per month (key = that
 * month's move day, "2026-12-04"), so a new month starts unticked. Pure: used by the page and the API.
 */
export interface Chore {
  id: string;
  label: string;
  url: string;
  note: string;
}
export interface ChoreTick {
  at: string;
  note?: string;
}
export interface Chores {
  v: 1;
  items: Chore[];
  /** month key -> chore id -> tick */
  done: Record<string, Record<string, ChoreTick>>;
}

const d = (id: string, label: string, url: string, note = ''): Chore => ({ id, label, url, note });

export const DEFAULT_CHORES: Chores = {
  v: 1,
  items: [
    d('pk-mes', 'Hive @mes: claim rewards', 'https://peakd.com/@mes/wallet'),
    d('pk-mestruth', 'Hive @mestruth: claim rewards', 'https://peakd.com/@mestruth/wallet'),
    d('pk-mathiew', 'Hive @mathiew: claim rewards', 'https://peakd.com/@mathiew/wallet'),
    d('pk-artgrafiken', 'Hive @artgrafiken: claim rewards', 'https://peakd.com/@artgrafiken/wallet'),
    d('he-rewards', 'Hive Engine: claim token rewards', 'https://hive-engine.com/rewards'),
    d('blurt', 'Blurt @mes: claim rewards', 'https://blurtwallet.com/@mes/transfers'),
    d('steem', 'Steem @mes: claim rewards', 'https://steemitwallet.com/@mes/transfers'),
    d('fly', 'Fly.trade: claim', 'https://app.fly.trade/fly'),
    d('donate', 'mes.fm/donate: check donations came in', 'https://mes.fm/donate'),
  ],
  done: {},
};

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
const okUrl = (u: string) => (/^https?:\/\/\S+$/i.test(u) ? u : '');

export function normalizeChores(raw: unknown): Chores {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const items: Chore[] = [];
  const seen = new Set<string>();
  for (const x of Array.isArray(r.items) ? r.items : DEFAULT_CHORES.items) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const id = str(o.id, 40).replace(/[^\w-]/g, '');
    const label = str(o.label, 120).trim();
    if (!id || seen.has(id) || (!label && !str(o.url, 500))) continue;
    seen.add(id);
    items.push({ id, label, url: okUrl(str(o.url, 500).trim()), note: str(o.note, 1000) });
    if (items.length >= 60) break;
  }
  const done: Chores['done'] = {};
  const dIn = (r.done && typeof r.done === 'object' ? r.done : {}) as Record<string, unknown>;
  // keep the newest 36 months
  for (const m of Object.keys(dIn).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().reverse().slice(0, 36)) {
    const row = dIn[m];
    if (!row || typeof row !== 'object') continue;
    const out: Record<string, ChoreTick> = {};
    for (const [id, t] of Object.entries(row as Record<string, unknown>)) {
      if (!t || typeof t !== 'object') continue;
      const tt = t as Record<string, unknown>;
      const at = str(tt.at, 40);
      if (!at) continue;
      const note = str(tt.note, 300);
      out[id.slice(0, 40)] = note ? { at, note } : { at };
    }
    if (Object.keys(out).length) done[m] = out;
  }
  return { v: 1, items, done };
}
