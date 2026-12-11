'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BASE_PATH } from '@/lib/basePath';
import { DEFAULT_CHORES, normalizeChores, type Chore, type Chores } from '@/lib/strategy/chores';
import { firstFriday } from '@/lib/strategy/bands';
import Fold from '@/components/strategy/Fold';

/**
 * First-Friday chores on mes.fm/strategy: claim rewards and similar, ticked once a month. Saved with the
 * strategy (POST { chores } to /api/strategy, Upstash `strategy:v1:chores`), a copy in this browser.
 */
const LS = 'mes-strategy:chores';
const btn = 'rounded-md border border-bg-border px-2.5 py-1 text-xs text-gray-200 hover:border-accent hover:text-accent disabled:opacity-40';
const inp = 'w-full rounded-md border border-bg-border bg-bg px-2 py-1 text-sm text-gray-100 focus:border-accent focus:outline-none';
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const host = (u: string) => {
  try {
    return new URL(u).host.replace(/^www\./, '') + new URL(u).pathname.replace(/\/$/, '');
  } catch {
    return u;
  }
};

/** the latest first Friday on or before today = the month these ticks belong to */
export function choreMonth(now: Date): string {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let ff = firstFriday(t.getFullYear(), t.getMonth());
  if (ff.getTime() > t.getTime()) ff = firstFriday(t.getFullYear(), t.getMonth() - 1);
  return ymd(ff);
}

function readLS(): Chores | null {
  try {
    const v = localStorage.getItem(LS);
    return v ? normalizeChores(JSON.parse(v)) : null;
  } catch {
    return null;
  }
}

export default function ChoresPanel({ server, loaded, due }: { server: Chores | null | undefined; loaded: boolean; due: boolean }) {
  const [c, setC] = useState<Chores | null>(null);
  const [month, setMonth] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState({ label: '', url: '', note: '' });
  const [save, setSave] = useState<'' | 'saving' | 'saved' | 'local'>('');
  const [undo, setUndo] = useState<{ item: Chore; at: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => setMonth(choreMonth(new Date())), []);
  useEffect(() => {
    if (c || !loaded) return;
    setC(server ? normalizeChores(server) : (readLS() ?? DEFAULT_CHORES));
  }, [server, loaded, c]);

  const put = useCallback((fn: (o: Chores) => Chores) => {
    setC((o) => {
      if (!o) return o;
      const next = normalizeChores(fn(o));
      try {
        localStorage.setItem(LS, JSON.stringify(next));
      } catch {
        /* private browsing */
      }
      clearTimeout(timer.current);
      setSave('saving');
      timer.current = setTimeout(async () => {
        try {
          const r = await fetch(`${BASE_PATH}/api/strategy`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chores: next }) });
          setSave(r.ok ? 'saved' : 'local');
        } catch {
          setSave('local');
        }
      }, 700);
      return next;
    });
  }, []);

  if (!c || !month) return null;
  const ticks = c.done[month] ?? {};
  const doneN = c.items.filter((i) => ticks[i.id]).length;
  const months = Object.keys(c.done).filter((m) => m < month).sort().reverse().slice(0, 3);

  const toggle = (id: string) =>
    put((o) => {
      const row = { ...(o.done[month] ?? {}) };
      if (row[id]) delete row[id];
      else row[id] = { at: new Date().toISOString() };
      return { ...o, done: { ...o.done, [month]: row } };
    });
  const setItem = (id: string, patch: Partial<Chore>) => put((o) => ({ ...o, items: o.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  const move = (id: string, d: -1 | 1) =>
    put((o) => {
      const a = [...o.items];
      const i = a.findIndex((x) => x.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= a.length) return o;
      [a[i], a[j]] = [a[j]!, a[i]!];
      return { ...o, items: a };
    });
  const remove = (id: string) => {
    const item = c.items.find((i) => i.id === id);
    if (!item) return;
    setUndo({ item, at: c.items.indexOf(item) });
    put((o) => ({ ...o, items: o.items.filter((i) => i.id !== id) }));
  };
  const add = () => {
    const label = draft.label.trim() || host(draft.url.trim());
    if (!label) return;
    let url = draft.url.trim();
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    put((o) => ({ ...o, items: [...o.items, { id: newId(), label, url, note: draft.note }] }));
    setDraft({ label: '', url: '', note: '' });
  };

  const allDone = doneN === c.items.length && c.items.length > 0;
  const monthName = new Date(`${month}T12:00:00`).toLocaleDateString('en-US', { month: 'long' });
  return (
    <Fold
      id="chores"
      title="Chores"
      defaultOpen={due && !allDone}
      tone={allDone ? 'done' : due ? 'accent' : undefined}
      summary={allDone ? `✓ All done for ${monthName}` : `${doneN} of ${c.items.length} done for ${monthName}`}
      right={
        <div className="flex flex-wrap items-center gap-2">
          {save && <span className="text-xs text-gray-500">{save === 'saving' ? 'Saving…' : save === 'saved' ? 'Saved' : 'Saved in this browser only'}</span>}
          {doneN > 0 && (
            <button type="button" className={btn} onClick={() => put((o) => ({ ...o, done: { ...o.done, [month]: {} } }))}>
              Untick all
            </button>
          )}
          <button type="button" className={btn} onClick={() => { setEdit((e) => !e); setEditing(null); }}>
            {edit ? 'Done editing' : '✎ Edit list'}
          </button>
        </div>
      }
    >
      <div className="h-1.5 rounded bg-bg-border/50">
        <div className="h-1.5 rounded bg-gain transition-all" style={{ width: `${c.items.length ? (doneN / c.items.length) * 100 : 0}%` }} />
      </div>

      <ul className={edit ? 'flex flex-col divide-y divide-bg-border/60' : 'grid gap-x-6 lg:grid-cols-2'}>
        {c.items.map((it, n) => {
          const t = ticks[it.id];
          const open = editing === it.id;
          return (
            <li key={it.id} className={`flex flex-col gap-1 ${edit ? 'py-2' : 'border-b border-bg-border/40 py-1.5'}`}>
              <div className="flex items-start gap-3">
                <input type="checkbox" checked={!!t} onChange={() => toggle(it.id)} className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--c-gain))]" aria-label={`Done: ${it.label}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    {it.url ? (
                      <a href={it.url} target="_blank" rel="noopener noreferrer" className={`font-semibold hover:text-accent ${t ? 'text-gray-500 line-through' : 'text-gray-100'}`}>
                        {it.label || host(it.url)} ↗
                      </a>
                    ) : (
                      <span className={`font-semibold ${t ? 'text-gray-500 line-through' : 'text-gray-100'}`}>{it.label}</span>
                    )}
                    {it.url && edit && <span className="truncate text-xs text-gray-500">{host(it.url)}</span>}
                    {t && <span className="text-xs text-gain">done {new Date(t.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>}
                  </div>
                  {!open && it.note && <p className="mt-0.5 whitespace-pre-wrap text-sm text-gray-400">{it.note}</p>}
                  {!open && !edit && (
                    <button type="button" className="text-xs text-gray-600 hover:text-accent" onClick={() => setEditing(it.id)}>
                      {it.note ? 'Edit note' : '+ note'}
                    </button>
                  )}
                  {open && (
                    <div className="mt-1 flex flex-col gap-1.5">
                      <textarea className={`${inp} min-h-[3.5rem]`} defaultValue={it.note} placeholder="Note (kept every month)" autoFocus onBlur={(e) => { setItem(it.id, { note: e.target.value }); setEditing(null); }} />
                      <p className="text-xs text-gray-500">Saved when you click away.</p>
                    </div>
                  )}
                </div>
                {edit && (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" className={btn} disabled={n === 0} onClick={() => move(it.id, -1)} aria-label="Move up">↑</button>
                    <button type="button" className={btn} disabled={n === c.items.length - 1} onClick={() => move(it.id, 1)} aria-label="Move down">↓</button>
                    <button type="button" className={btn} onClick={() => remove(it.id)} aria-label={`Remove ${it.label}`}>✕</button>
                  </div>
                )}
              </div>
              {edit && (
                <div className="ml-7 grid gap-1.5 sm:grid-cols-2">
                  <input className={inp} defaultValue={it.label} placeholder="Name" onBlur={(e) => e.target.value.trim() !== it.label && setItem(it.id, { label: e.target.value.trim() })} />
                  <input className={inp} defaultValue={it.url} placeholder="https://… (optional)" onBlur={(e) => {
                    let u = e.target.value.trim();
                    if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
                    if (u !== it.url) setItem(it.id, { url: u });
                  }} />
                  <textarea className={`${inp} sm:col-span-2`} defaultValue={it.note} placeholder="Note" onBlur={(e) => e.target.value !== it.note && setItem(it.id, { note: e.target.value })} />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {undo && (
        <p className="text-sm text-gray-400">
          Removed “{undo.item.label}”.{' '}
          <button type="button" className="text-accent hover:underline" onClick={() => {
            const u = undo;
            put((o) => { const a = [...o.items]; a.splice(Math.min(u.at, a.length), 0, u.item); return { ...o, items: a }; });
            setUndo(null);
          }}>Undo</button>
        </p>
      )}

      {edit && (
        <div className="flex flex-col gap-1.5 rounded-md border border-dashed border-bg-border p-2.5">
          <p className="text-xs font-semibold text-gray-300">Add a chore</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            <input className={inp} value={draft.label} placeholder="Name, e.g. Claim HBD interest" onChange={(e) => setDraft({ ...draft, label: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
            <input className={inp} value={draft.url} placeholder="Link (optional)" onChange={(e) => setDraft({ ...draft, url: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
            <textarea className={`${inp} sm:col-span-2`} value={draft.note} placeholder="Note (optional)" onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={add} disabled={!draft.label.trim() && !draft.url.trim()}>+ Add</button>
            <button type="button" className={btn} onClick={() => confirm('Put back the starting list? Your own items and notes are replaced; ticks stay.') && put((o) => ({ ...DEFAULT_CHORES, done: o.done }))}>
              Reset to the starting list
            </button>
          </div>
        </div>
      )}

      {months.length > 0 && (
        <p className="text-xs text-gray-500">
          Earlier: {months.map((m) => `${new Date(`${m}T12:00:00`).toLocaleDateString('en-US', { month: 'short' })} ${Object.keys(c.done[m] ?? {}).length}/${c.items.length}`).join(' · ')}
        </p>
      )}
    </Fold>
  );
}
