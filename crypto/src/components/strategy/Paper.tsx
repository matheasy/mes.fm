'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BASE_PATH } from '@/lib/basePath';
import Fold from '@/components/strategy/Fold';
import { normalizePaper, PAPER_COINS, scorePaper, totalsPaper, type PaperCoin, type PaperIdea, type PaperScore } from '@/lib/strategy/paper';

/**
 * Pretend-money test log (see lib/strategy/paper.ts). Saved with POST { paper } to /api/strategy, Upstash
 * `strategy:v1:paper`; in this browser too, so the local preview works without a database.
 */
const LS = 'mes-strategy:paper';
const btn = 'rounded-md border border-bg-border px-2.5 py-1.5 text-xs text-gray-200 hover:border-accent hover:text-accent disabled:opacity-40';
const inp = 'w-full rounded-md border border-bg-border bg-bg px-2 py-1.5 text-sm text-gray-100 focus:border-accent focus:outline-none';
const usd = (n: number) => `${n < 0 ? '−' : '+'}$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const pct = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n * 100).toFixed(1)}%`;
const price = (n: number | null) => (n == null ? '…' : `$${n.toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 0 : n >= 1 ? 2 : 4 })}`);
const tone = (n: number) => (n >= 0 ? 'text-gain' : 'text-loss');
const END: Record<NonNullable<PaperScore['end']>, string> = { target: 'Reached the target', stop: 'Hit the limit', time: 'Time was up', hand: 'Closed by you' };
const localDay = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function readLS(): PaperIdea[] {
  try {
    return normalizePaper(JSON.parse(localStorage.getItem(LS) ?? '[]'));
  } catch {
    return [];
  }
}

const EMPTY = { coin: 'BTC' as PaperCoin, side: 'up' as 'up' | 'down', usd: '100', target: '20', stop: '10', days: '30', why: '' };

export default function PaperPanel({ server, loaded, days, prices }: { server: PaperIdea[] | null | undefined; loaded: boolean; days: string[] | undefined; prices: Record<string, (number | null)[]> | undefined }) {
  const [list, setList] = useState<PaperIdea[] | null>(null);
  const [f, setF] = useState(EMPTY);
  const [save, setSave] = useState<'' | 'saving' | 'saved' | 'local'>('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (list || !loaded) return;
    setList(server ? normalizePaper(server) : readLS());
  }, [server, loaded, list]);

  const put = useCallback((next: PaperIdea[]) => {
    const clean = normalizePaper(next);
    setList(clean);
    try {
      localStorage.setItem(LS, JSON.stringify(clean));
    } catch {
      /* private browsing */
    }
    clearTimeout(timer.current);
    setSave('saving');
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`${BASE_PATH}/api/strategy`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paper: clean }) });
        setSave(r.ok ? 'saved' : 'local');
      } catch {
        setSave('local');
      }
    }, 500);
  }, []);

  const rows = useMemo(() => (list ?? []).map((idea) => ({ idea, score: scorePaper(idea, days ?? [], prices ?? {}) })), [list, days, prices]);
  const t = useMemo(() => totalsPaper(rows), [rows]);
  if (!list) return null;
  const open = rows.filter((r) => r.score.state !== 'done').length;
  const patch = (id: string, o: Partial<PaperIdea>) => put(list.map((x) => (x.id === id ? { ...x, ...o } : x)));
  const add = () => {
    const made = normalizePaper([{ ...f, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, date: localDay() }]);
    if (!made.length) return;
    put([...made, ...list]);
    setF({ ...EMPTY, coin: f.coin, usd: f.usd });
  };
  const box = (k: 'usd' | 'target' | 'stop' | 'days', label: string) => (
    <label className="flex flex-col gap-1 text-xs text-gray-400">
      {label}
      <input className={`${inp} tabular-nums`} inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </label>
  );

  return (
    <Fold
      id="paper"
      title="Pretend-money tests"
      defaultOpen={false}
      summary={list.length ? `${open} running · ${t.done} finished${t.done ? ` · ${usd(t.usd)} pretend` : ''}` : 'Try an idea without real money first'}
      right={save ? <span className="text-xs text-gray-500">{save === 'saving' ? 'Saving…' : save === 'saved' ? 'Saved' : 'Saved in this browser only'}</span> : undefined}
    >
      <p className="text-sm text-gray-400">Write an idea down before you know how it ends. The page follows it with daily prices, takes off 0.6% for costs, and compares it with holding Bitcoin over the same days. Nothing is bought or sold.</p>
      <form
        className="flex flex-col gap-2 rounded-md border border-bg-border/70 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <label className="flex flex-col gap-1 text-xs text-gray-400">
            Coin
            <select className={inp} value={f.coin} onChange={(e) => setF({ ...f, coin: e.target.value as PaperCoin })}>
              {PAPER_COINS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-gray-400">
            I think it goes
            <select className={inp} value={f.side} onChange={(e) => setF({ ...f, side: e.target.value as 'up' | 'down' })}>
              <option value="up">Up</option>
              <option value="down">Down</option>
            </select>
          </label>
          {box('usd', 'Pretend dollars')}
          {box('target', 'Stop at a win of %')}
          {box('stop', 'Give up at a loss of %')}
          {box('days', 'Or after days')}
        </div>
        <label className="flex flex-col gap-1 text-xs text-gray-400">
          Why, and where the idea came from
          <textarea className={`${inp} min-h-[3rem]`} value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className={`${btn} border-accent text-accent`} disabled={!f.why.trim() || !(Number(f.usd) >= 1)}>Start the test</button>
          {!f.why.trim() && <span className="text-xs text-gray-500">Write the reason first: it is what you check later.</span>}
        </div>
      </form>

      {t.done > 0 && (
        <div className="flex flex-col gap-2">
          <dl className="grid grid-cols-2 gap-2 text-sm tabular-nums sm:grid-cols-4">
            <div><dt className="text-xs text-gray-500">Finished ideas</dt><dd className={tone(t.usd)}>{usd(t.usd)}</dd></div>
            <div><dt className="text-xs text-gray-500">Bitcoin instead</dt><dd className={tone(t.btcUsd)}>{usd(t.btcUsd)}</dd></div>
            <div><dt className="text-xs text-gray-500">Made money</dt><dd className="text-gray-100">{t.wins} of {t.done}</dd></div>
            <div><dt className="text-xs text-gray-500">Beat Bitcoin</dt><dd className="text-gray-100">{t.beatBtc} of {t.done}</dd></div>
          </dl>
          <p className="text-sm text-gray-300">{t.verdict}</p>
        </div>
      )}

      <ul className="flex flex-col gap-2">
        {rows.map(({ idea: x, score: s }) => (
          <li key={x.id} className="flex flex-col gap-1.5 rounded-md border border-bg-border/70 p-3 text-sm">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <b className="text-gray-100">{x.coin} {x.side === 'up' ? '▲ up' : '▼ down'}</b>
              <span className="text-xs text-gray-500">{x.date} · ${x.usd.toLocaleString('en-US')}</span>
              <span className="ml-auto tabular-nums">
                {s.state === 'waiting' ? <span className="text-gray-500">Waiting for the day&apos;s price</span> : (
                  <>
                    <b className={tone(s.pct)}>{pct(s.pct)}</b>
                    {s.btcPct != null && <span className="text-xs text-gray-500"> · Bitcoin {pct(s.btcPct)}</span>}
                  </>
                )}
              </span>
            </div>
            {x.why && <p className="whitespace-pre-wrap text-gray-300">{x.why}</p>}
            <p className="text-xs text-gray-500">
              {s.from != null && `${price(s.from)} → ${price(s.to)} · ${s.heldDays} day${s.heldDays === 1 ? '' : 's'} · `}
              {s.end ? END[s.end] : [x.target != null && `win at ${x.target}%`, x.stop != null && `limit ${x.stop}%`, x.days != null && `${x.days} days`].filter(Boolean).join(' · ') || 'No exit rule'}
            </p>
            {s.state === 'done' && (
              <input
                className={inp}
                defaultValue={x.learned ?? ''}
                placeholder="What did it teach you?"
                aria-label="What did it teach you?"
                onBlur={(e) => e.target.value.trim() !== (x.learned ?? '') && patch(x.id, { learned: e.target.value })}
              />
            )}
            <div className="flex flex-wrap gap-1.5">
              {s.state === 'open' && <button type="button" className={btn} onClick={() => patch(x.id, { closed: localDay() })}>Close it now</button>}
              {x.closed && <button type="button" className={btn} onClick={() => patch(x.id, { closed: undefined })}>Reopen</button>}
              <button type="button" className={btn} onClick={() => window.confirm('Delete this test? Bad ideas are worth keeping: they show what does not work.') && put(list.filter((y) => y.id !== x.id))}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </Fold>
  );
}
