'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { fetchApiResult } from '@/lib/apiFetcher';
import { BASE_PATH } from '@/lib/basePath';
import Fold from '@/components/strategy/Fold';
import { BOT_QUESTIONS, BOTS, changeOver, normalizeBots, type BotCheck, type BotChecks, type BotId } from '@/lib/strategy/extras';

/**
 * Monthly check of the two trading setups (AI trading wallet = /ai-trading, MikeFA = /mfa) on
 * mes.fm/strategy: value now, 24 h / 30 day change, the value at last month's check, and a saved
 * verdict + note per bot per month (POST { bots } to /api/strategy, Upstash `strategy:v1:bots`).
 * The wallets' numbers load only while the panel is open (those APIs are slow).
 */
const LS = 'mes-strategy:bots';
const btn = 'rounded-md border border-bg-border px-2.5 py-1 text-xs text-gray-200 hover:border-accent hover:text-accent disabled:opacity-40';
const inp = 'w-full rounded-md border border-bg-border bg-bg px-2 py-1 text-sm text-gray-100 focus:border-accent focus:outline-none';
const usd0 = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const signed = (n: number) => `${n >= 0 ? '+' : ''}${usd0(n)}`;
const pctS = (n: number | null) => (n == null ? '' : ` (${n >= 0 ? '+' : ''}${(n * 100).toFixed(1)}%)`);
const VERDICT: Record<NonNullable<BotCheck['verdict']>, { label: string; cls: string }> = {
  good: { label: '👍 Running fine', cls: 'text-gain border-gain/60' },
  watch: { label: '👀 Keep an eye on it', cls: 'text-yellow-300 border-yellow-300/60' },
  stop: { label: '✋ Stop / fix it', cls: 'text-loss border-loss/60' },
};

type Summary = { totalValueUsd: number; change24hUsd: number; change24hPct: number; holdings: unknown[]; fetchedAt: string };
type Point = { timestamp: string; totalValueUsd: number };

function readLS(): BotChecks | null {
  try {
    const v = localStorage.getItem(LS);
    return v ? normalizeBots(JSON.parse(v)) : null;
  } catch {
    return null;
  }
}

function BotCard({ id, month, checks, onSave }: { id: BotId; month: string; checks: BotChecks; onSave: (c: BotCheck | null) => void }) {
  const bot = BOTS.find((b) => b.id === id)!;
  // /finance/ai/api/... on mes.fm; the app's own BASE_PATH is /finance
  const root = BASE_PATH.replace(/\/finance$/, '') + bot.api;
  const pf = useSWR(`${root}/portfolio`, (u: string) => fetchApiResult<Summary>(u), { revalidateOnFocus: false, shouldRetryOnError: false });
  const hist = useSWR(`${root}/portfolio/history`, (u: string) => fetchApiResult<Point[]>(u), { revalidateOnFocus: false, shouldRetryOnError: false });
  const now = pf.data?.totalValueUsd ?? null;
  const c30 = changeOver(hist.data ?? [], 30, now);
  const mine = checks[month]?.[id];
  const prevMonth = Object.keys(checks).filter((m) => m < month && checks[m]?.[id]?.usd != null).sort().reverse()[0];
  const prev = prevMonth ? checks[prevMonth]![id]! : null;
  const [note, setNote] = useState(mine?.note ?? '');
  useEffect(() => setNote(mine?.note ?? ''), [mine?.note]);

  const save = (verdict: BotCheck['verdict']) => onSave({ at: new Date().toISOString(), usd: now ?? mine?.usd, verdict, note: note.trim() || undefined });

  return (
    <div className="flex flex-col gap-2 rounded-md border border-bg-border/70 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a href={bot.page} target="_blank" rel="noopener noreferrer" className="font-semibold text-gray-100 hover:text-accent">{bot.name} ↗</a>
        {mine && <span className={`rounded border px-1.5 py-0.5 text-xs ${mine.verdict ? VERDICT[mine.verdict].cls : 'text-gray-400 border-bg-border'}`}>{mine.verdict ? VERDICT[mine.verdict].label : 'Checked'}</span>}
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm tabular-nums">
        <dt className="text-gray-500">Value now</dt>
        <dd className="text-right text-gray-100">{pf.error ? <span className="text-loss">couldn&apos;t load</span> : now == null ? '…' : usd0(now)}</dd>
        <dt className="text-gray-500">Last 24 h</dt>
        <dd className={`text-right ${(pf.data?.change24hUsd ?? 0) >= 0 ? 'text-gain' : 'text-loss'}`}>{pf.data ? `${signed(pf.data.change24hUsd)}${pctS(pf.data.change24hPct / 100)}` : '…'}</dd>
        <dt className="text-gray-500">Last 30 days</dt>
        <dd className={`text-right ${(c30?.usd ?? 0) >= 0 ? 'text-gain' : 'text-loss'}`}>{c30 ? `${signed(c30.usd)}${pctS(c30.pct)}` : hist.isLoading ? '…' : '—'}</dd>
        {prev && prev.usd != null && (
          <>
            <dt className="text-gray-500">Since {new Date(`${prevMonth}T12:00:00`).toLocaleDateString('en-US', { month: 'short' })} check</dt>
            <dd className={`text-right ${now != null && now - prev.usd >= 0 ? 'text-gain' : 'text-loss'}`}>{now == null ? '…' : `${signed(now - prev.usd)}${pctS(prev.usd > 0 ? (now - prev.usd) / prev.usd : null)}`}</dd>
          </>
        )}
      </dl>
      {prev?.note && <p className="text-xs text-gray-500">Last time: {prev.note}</p>}
      <textarea className={`${inp} min-h-[2.5rem]`} value={note} placeholder="What you saw / decided (optional)" onChange={(e) => setNote(e.target.value)} onBlur={() => mine && note.trim() !== (mine.note ?? '') && onSave({ ...mine, note: note.trim() || undefined })} />
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(VERDICT) as NonNullable<BotCheck['verdict']>[]).map((v) => (
          <button key={v} type="button" className={`${btn} ${mine?.verdict === v ? VERDICT[v].cls : ''}`} onClick={() => save(v)}>{VERDICT[v].label}</button>
        ))}
        {mine && <button type="button" className={btn} onClick={() => onSave(null)}>Undo</button>}
      </div>
    </div>
  );
}

export default function BotsPanel({ server, loaded, month, due }: { server: BotChecks | null | undefined; loaded: boolean; month: string; due: boolean }) {
  const [b, setB] = useState<BotChecks | null>(null);
  const [save, setSave] = useState<'' | 'saving' | 'saved' | 'local'>('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (b || !loaded) return;
    setB(server ? normalizeBots(server) : (readLS() ?? {}));
  }, [server, loaded, b]);

  const put = useCallback((id: BotId, c: BotCheck | null) => {
    setB((o) => {
      const row = { ...((o ?? {})[month] ?? {}) };
      if (c) row[id] = c;
      else delete row[id];
      const next = normalizeBots({ ...(o ?? {}), [month]: row });
      try {
        localStorage.setItem(LS, JSON.stringify(next));
      } catch {
        /* private browsing */
      }
      clearTimeout(timer.current);
      setSave('saving');
      timer.current = setTimeout(async () => {
        try {
          const r = await fetch(`${BASE_PATH}/api/strategy`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bots: next }) });
          setSave(r.ok ? 'saved' : 'local');
        } catch {
          setSave('local');
        }
      }, 500);
      return next;
    });
  }, [month]);

  if (!b || !month) return null;
  const row = b[month] ?? {};
  const n = BOTS.filter((x) => row[x.id]).length;
  const allDone = n === BOTS.length;
  const monthName = new Date(`${month}T12:00:00`).toLocaleDateString('en-US', { month: 'long' });
  const past = Object.keys(b).filter((m) => m < month).sort().reverse().slice(0, 6);

  return (
    <Fold
      id="bots"
      title="Trading bots"
      defaultOpen={due && !allDone}
      tone={allDone ? 'done' : due ? 'accent' : undefined}
      summary={allDone ? `✓ AI + MikeFA checked for ${monthName}` : `${n} of 2 checked for ${monthName} · first Friday of each month`}
      right={save ? <span className="text-xs text-gray-500">{save === 'saving' ? 'Saving…' : save === 'saved' ? 'Saved' : 'Saved in this browser only'}</span> : undefined}
    >
      <details className="text-sm text-gray-400">
        <summary className="cursor-pointer text-xs text-gray-500 hover:text-accent">What to look at</summary>
        <ul className="ml-5 mt-1 list-disc">
          {BOT_QUESTIONS.map((q) => <li key={q}>{q}</li>)}
        </ul>
      </details>
      <div className="grid gap-3 md:grid-cols-2">
        {BOTS.map((x) => <BotCard key={x.id} id={x.id} month={month} checks={b} onSave={(c) => put(x.id, c)} />)}
      </div>
      {past.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="text-gray-500"><tr><th className="py-1 text-left font-normal">Earlier checks</th>{BOTS.map((x) => <th key={x.id} className="text-right font-normal">{x.name}</th>)}</tr></thead>
            <tbody>
              {past.map((m) => (
                <tr key={m} className="border-t border-bg-border/40">
                  <td className="py-1 text-gray-400">{new Date(`${m}T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</td>
                  {BOTS.map((x) => {
                    const c = b[m]?.[x.id];
                    return <td key={x.id} className="text-right text-gray-300" title={c?.note}>{c ? `${c.usd != null ? usd0(c.usd) : '—'} ${c.verdict === 'good' ? '👍' : c.verdict === 'watch' ? '👀' : c.verdict === 'stop' ? '✋' : ''}` : '—'}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Fold>
  );
}
