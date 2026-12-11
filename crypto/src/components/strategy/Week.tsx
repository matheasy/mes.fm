'use client';

/**
 * "This week" strip at the top of mes.fm/strategy (2026-12-11): the Friday look at a glance.
 * Portfolio (the four strategy sections) vs about a week ago, Bitcoin vs 7 days ago, the mix in one
 * line and the market mood in one word. Everything comes from data the page already loads.
 */
import type { HistPoint } from '@/lib/portfolioDaily';

const usd0 = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const sgn = (n: number) => (n >= 0 ? '+' : '');

/** value of the four sections on the last saved day at least 6 days ago (and at most 12) */
export function weekAgo(hist: HistPoint[], today: string): { d: string; v: number } | null {
  const t = Date.parse(`${today}T12:00:00Z`);
  let best: { d: string; v: number } | null = null;
  for (const p of hist) {
    const age = (t - Date.parse(`${p.d}T12:00:00Z`)) / 86_400_000;
    if (age < 6 || age > 12) continue;
    const v = p.sov + p.tokens + p.lp + p.cash;
    if (v > 0 && (!best || p.d > best.d)) best = { d: p.d, v };
  }
  return best;
}

function Tile({ label, value, sub, tone, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'gain' | 'loss' | 'muted'; href?: string }) {
  const inner = (
    <>
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-gray-100">{value}</p>
      {sub && <p className={`text-xs tabular-nums ${tone === 'gain' ? 'text-gain' : tone === 'loss' ? 'text-loss' : 'text-gray-400'}`}>{sub}</p>}
    </>
  );
  const cls = 'rounded-md border border-bg-border/70 px-3 py-2';
  return href ? <a href={href} className={`${cls} hover:border-accent`}>{inner}</a> : <div className={cls}>{inner}</div>;
}

export default function WeekStrip({
  total,
  hist,
  today,
  btc,
  mix,
  mood,
}: {
  total: number | null;
  hist: HistPoint[];
  today: string;
  /** daily BTC closes, oldest first */
  btc: (number | null)[];
  mix: { off: string[]; urgent: boolean } | null;
  mood: { label: string; tone: 'buy' | 'sell' | 'neutral' } | null;
}) {
  const wa = weekAgo(hist, today);
  const wk = total != null && wa ? total - wa.v : null;
  const b = btc.filter((x): x is number => x != null);
  const bNow = b[b.length - 1] ?? null;
  const b7 = b.length > 7 ? b[b.length - 8]! : null;
  const bCh = bNow != null && b7 ? (bNow - b7) / b7 : null;
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <Tile
        label="Portfolio (4 sections)"
        value={total == null ? '…' : usd0(total)}
        sub={wk == null || !wa ? 'No number from a week ago yet' : `${sgn(wk)}${usd0(wk)} (${sgn(wk)}${((wk / wa.v) * 100).toFixed(1)}%) since ${new Date(`${wa.d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`}
        tone={wk == null ? 'muted' : wk >= 0 ? 'gain' : 'loss'}
        href="https://mes.fm/portfolio"
      />
      <Tile
        label="Bitcoin"
        value={bNow == null ? '…' : usd0(bNow)}
        sub={bCh == null ? undefined : `${sgn(bCh)}${(bCh * 100).toFixed(1)}% in 7 days`}
        tone={bCh == null ? 'muted' : bCh >= 0 ? 'gain' : 'loss'}
      />
      <Tile
        label="Mix"
        value={!mix ? '…' : mix.off.length ? `${mix.off.length} off band` : 'All in band'}
        sub={!mix ? undefined : mix.off.length ? `${mix.off.join(', ')}${mix.urgent ? ' · far off: OK to act now' : ' · fixed on move day'}` : 'Nothing to fix'}
        tone={!mix ? 'muted' : mix.urgent ? 'loss' : mix.off.length ? 'muted' : 'gain'}
        href="#mix"
      />
      <Tile label="Market mood" value={mood?.label ?? '…'} sub={<a href="https://mes.fm/signals" className="text-accent hover:underline">More numbers on /signals ↗</a>} />
    </div>
  );
}
