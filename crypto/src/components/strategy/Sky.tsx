'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BASE_PATH } from '@/lib/basePath';
import Fold from '@/components/strategy/Fold';
import { ASTRO_URL, degInSign, elementOf, normalizeSky, phaseName, SIGN_GLYPH, SIGNS, signOf, skyNow, type SkySnap } from '@/lib/strategy/extras';

/**
 * Quarterly sky snapshot on mes.fm/strategy (first Friday of each quarter): where the Sun, Moon and planets
 * are by zodiac sign, the Moon phase and which planets are retrograde, saved next to the portfolio total
 * (POST { sky } to /api/strategy, Upstash `strategy:v1:sky`). Same Astronomy Engine copy as mes.fm/moon,
 * loaded only when the panel is opened. For fun: look for patterns over the years.
 */
const LS = 'mes-strategy:sky';
const btn = 'rounded-md border border-bg-border px-2.5 py-1 text-xs text-gray-200 hover:border-accent hover:text-accent disabled:opacity-40';
const btnP = 'rounded-md bg-accent px-3 py-1 text-xs font-semibold text-bg hover:opacity-90 disabled:opacity-40';
const usd0 = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const MOON_ICON = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'];
const moonIcon = (a: number) => MOON_ICON[Math.round((((a % 360) + 360) % 360) / 45) % 8]!;

declare global {
  interface Window {
    Astronomy?: Parameters<typeof skyNow>[0];
  }
}
let astroP: Promise<NonNullable<Window['Astronomy']>> | null = null;
function loadAstro() {
  if (window.Astronomy) return Promise.resolve(window.Astronomy);
  astroP ??= new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = ASTRO_URL;
    s.async = true;
    s.onload = () => (window.Astronomy ? ok(window.Astronomy) : bad(new Error('no Astronomy')));
    s.onerror = () => {
      astroP = null;
      bad(new Error('Could not load the astronomy code'));
    };
    document.head.appendChild(s);
  });
  return astroP;
}

function readLS(): SkySnap[] | null {
  try {
    const v = localStorage.getItem(LS);
    return v ? normalizeSky(JSON.parse(v)) : null;
  } catch {
    return null;
  }
}

function Chart({ snap }: { snap: Pick<SkySnap, 'pos' | 'phase' | 'lit'> }) {
  return (
    <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
      {snap.pos.map((p) => {
        const s = signOf(p.lon);
        return (
          <div key={p.b} className="flex items-baseline justify-between gap-2 border-b border-bg-border/40 py-1">
            <span className="text-gray-300">{p.b}</span>
            <span className="tabular-nums text-gray-100">
              {Math.floor(degInSign(p.lon))}° <span aria-hidden>{SIGN_GLYPH[s]}</span> {SIGNS[s]}
              {p.retro && <span className="ml-1 text-yellow-300" title="Retrograde (looks like it moves backwards)">℞</span>}
              <span className="ml-2 text-xs text-gray-500">{elementOf(s)}</span>
            </span>
          </div>
        );
      })}
      <div className="flex items-baseline justify-between gap-2 py-1 sm:col-span-2">
        <span className="text-gray-300">Moon phase</span>
        <span className="text-gray-100">{moonIcon(snap.phase)} {phaseName(snap.phase)} · {Math.round(snap.lit * 100)}% lit</span>
      </div>
    </div>
  );
}

export default function SkyPanel({ server, loaded, due, totalUsd, mood }: { server: SkySnap[] | null | undefined; loaded: boolean; due: boolean; totalUsd: number | null; mood: number | null }) {
  const [list, setList] = useState<SkySnap[] | null>(null);
  const [now, setNow] = useState<Pick<SkySnap, 'pos' | 'phase' | 'lit'> | null>(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [save, setSave] = useState<'' | 'saving' | 'saved' | 'local'>('');
  const [show, setShow] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (list || !loaded) return;
    setList(server ? normalizeSky(server) : (readLS() ?? []));
  }, [server, loaded, list]);

  const put = useCallback((fn: (o: SkySnap[]) => SkySnap[]) => {
    setList((o) => {
      const next = normalizeSky(fn(o ?? []));
      try {
        localStorage.setItem(LS, JSON.stringify(next));
      } catch {
        /* private browsing */
      }
      clearTimeout(timer.current);
      setSave('saving');
      timer.current = setTimeout(async () => {
        try {
          const r = await fetch(`${BASE_PATH}/api/strategy`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sky: next }) });
          setSave(r.ok ? 'saved' : 'local');
        } catch {
          setSave('local');
        }
      }, 500);
      return next;
    });
  }, []);

  const compute = useCallback(() => {
    setErr('');
    loadAstro()
      .then((A) => setNow(skyNow(A, new Date())))
      .catch((e: Error) => setErr(e.message));
  }, []);

  if (!list) return null;
  const today = ymd(new Date());
  const todays = list.find((x) => x.date === today);
  const last = list[0];
  const take = () => {
    if (!now) return;
    const snap: SkySnap = { id: `s${Date.now().toString(36)}`, date: today, at: new Date().toISOString(), ...now, totalUsd: totalUsd ?? undefined, mood: mood ?? undefined, note: note.trim() || undefined };
    put((o) => [snap, ...o.filter((x) => x.date !== today)]);
    setNote('');
  };
  const sun = last?.pos.find((p) => p.b === 'Sun');

  return (
    <Fold
      id="sky"
      title="Sky snapshot"
      defaultOpen={due && !todays}
      tone={todays ? 'done' : due ? 'accent' : undefined}
      summary={
        todays
          ? '✓ Saved today'
          : last
            ? `Last: ${new Date(`${last.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}${sun ? ` · Sun in ${SIGNS[signOf(sun.lon)]}` : ''} · first Friday of each quarter`
            : 'First Friday of each quarter: save where the planets are, for fun'
      }
      right={save ? <span className="text-xs text-gray-500">{save === 'saving' ? 'Saving…' : save === 'saved' ? 'Saved' : 'Saved in this browser only'}</span> : undefined}
    >
      <SkyBody now={now} compute={compute} err={err} />
      {now && (
        <div className="flex flex-wrap items-center gap-2">
          <input className="min-w-[12rem] flex-1 rounded-md border border-bg-border bg-bg px-2 py-1 text-sm text-gray-100 focus:border-accent focus:outline-none" value={note} placeholder="Note (optional), e.g. BTC just broke $X" onChange={(e) => setNote(e.target.value)} />
          <button type="button" className={btnP} onClick={take}>{todays ? 'Save again (replace today)' : 'Save today’s sky'}</button>
          {totalUsd != null && <span className="text-xs text-gray-500">with portfolio {usd0(totalUsd)}{mood != null ? `, market mood ${mood >= 0 ? '+' : ''}${mood.toFixed(2)} (+ = fearful, − = greedy)` : ''}</span>}
        </div>
      )}
      <p className="text-xs text-gray-500">
        Same maths as <a className="text-accent hover:underline" href="https://mes.fm/moon" target="_blank" rel="noopener noreferrer">mes.fm/moon</a> (tropical zodiac, as seen from Earth). More on{' '}
        <a className="text-accent hover:underline" href="https://mes.fm/zodiac" target="_blank" rel="noopener noreferrer">mes.fm/zodiac</a>. ℞ = retrograde.
      </p>

      {list.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="text-gray-500">
              <tr>
                <th className="py-1 text-left font-normal">Saved</th>
                <th className="text-left font-normal">Sun</th>
                <th className="text-left font-normal">Moon</th>
                <th className="text-left font-normal">℞</th>
                <th className="text-right font-normal">Portfolio</th>
                <th className="text-right font-normal">vs before</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((x, i) => {
                const prev = list[i + 1];
                const ch = x.totalUsd != null && prev?.totalUsd ? (x.totalUsd - prev.totalUsd) / prev.totalUsd : null;
                const sg = (b: string) => { const p = x.pos.find((q) => q.b === b); return p ? `${SIGN_GLYPH[signOf(p.lon)]} ${SIGNS[signOf(p.lon)]}` : '—'; };
                return [
                  <tr key={x.id} className="border-t border-bg-border/40">
                    <td className="py-1 text-gray-300">{new Date(`${x.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                    <td className="text-gray-200">{sg('Sun')}</td>
                    <td className="text-gray-200">{sg('Moon')} {moonIcon(x.phase)}</td>
                    <td className="text-yellow-300">{x.pos.filter((p) => p.retro).map((p) => p.b.slice(0, 3)).join(' ') || '—'}</td>
                    <td className="text-right text-gray-200">{x.totalUsd != null ? usd0(x.totalUsd) : '—'}</td>
                    <td className={`text-right ${ch == null ? 'text-gray-500' : ch >= 0 ? 'text-gain' : 'text-loss'}`}>{ch == null ? '—' : `${ch >= 0 ? '+' : ''}${(ch * 100).toFixed(1)}%`}</td>
                    <td className="whitespace-nowrap text-right">
                      <button type="button" className="text-gray-500 hover:text-accent" onClick={() => setShow(show === x.id ? null : x.id)}>{show === x.id ? 'Hide' : 'All'}</button>
                      <button type="button" className="ml-2 text-gray-600 hover:text-loss" aria-label="Delete this snapshot" onClick={() => confirm('Delete this sky snapshot?') && put((o) => o.filter((y) => y.id !== x.id))}>✕</button>
                    </td>
                  </tr>,
                  show === x.id && (
                    <tr key={`${x.id}-d`}>
                      <td colSpan={7} className="pb-3 pt-1">
                        <Chart snap={x} />
                        {x.note && <p className="mt-1 text-gray-400">{x.note}</p>}
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </Fold>
  );
}

/** mounts only while the panel is open, so the astronomy code loads only then */
function SkyBody({ now, compute, err }: { now: Pick<SkySnap, 'pos' | 'phase' | 'lit'> | null; compute: () => void; err: string }) {
  useEffect(() => {
    if (!now) compute();
  }, [now, compute]);
  if (err)
    return (
      <p className="text-sm text-loss">
        {err}. <button type="button" className={btn} onClick={compute}>Try again</button>
      </p>
    );
  if (!now) return <p className="text-sm text-gray-500">Working out the sky…</p>;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-gray-500">Right now:</p>
      <Chart snap={now} />
    </div>
  );
}
