import type { LpEarnings, PeriodEarned } from '@/lib/lpEarnings';

const usd = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const about = (p: PeriodEarned) => `${p.estimated ? '~' : ''}${usd(p.total)}`;

/** One line for the overview card and mes.fm/strategy */
export function LpEarnedLine({ e }: { e: LpEarnings }) {
  return (
    <>
      Earned: <b className="text-gain">{about(e.last30)}</b> in the last 30 days · {about(e.lastMonth)} in {e.lastMonth.label} · {about(e.lastQuarter)} in {e.lastQuarter.label}
      {e.yearlyPct !== null && ` · about ${e.yearlyPct.toFixed(1)}% a year`}
    </>
  );
}

/** mes.fm/lp: trading fees + CAKE per period, and a bar per month */
export default function LpEarned({ e }: { e: LpEarnings }) {
  const top = Math.max(...e.months.map((m) => m.total), 0.01);
  const anyEstimate = [e.last30, e.lastMonth, e.lastQuarter, e.last12, ...e.months].some((p) => p.estimated);
  return (
    <div className="panel flex flex-col gap-4">
      <p className="stat-label">Earned: trading fees + CAKE rewards</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[e.last30, e.lastMonth, e.lastQuarter, e.last12].map((p) => (
          <div key={p.label}>
            <p className="text-xs text-gray-400">{p.label}</p>
            <p className="text-2xl font-semibold text-gain">{about(p)}</p>
            <p className="text-xs text-gray-500">
              {usd(p.fees)} fees + {usd(p.rewards)} CAKE
            </p>
          </div>
        ))}
      </div>
      <p className="text-sm text-gray-300">
        {e.yearlyPct !== null && <>At the last 30 days&apos; pace: about {e.yearlyPct.toFixed(1)}% a year on today&apos;s position. </>}
        Waiting to be collected now: {usd(e.waitingUsd)}.
      </p>
      <ul className="flex flex-col gap-1 text-sm" aria-label="Earned per month">
        {[...e.months].reverse().map((m, i) => (
          <li key={m.label} className="grid grid-cols-[5.5rem_1fr_5rem] items-center gap-2" title={`${usd(m.fees)} fees + ${usd(m.rewards)} CAKE`}>
            <span className="text-gray-400">{m.label}</span>
            <span className="h-3 overflow-hidden rounded bg-bg-border/40">
              <span className="block h-full rounded bg-gain" style={{ width: `${(m.total / top) * 100}%` }} />
            </span>
            <span className="text-right tabular-nums text-gray-200">
              {about(m)}
              {i === 0 ? '*' : ''}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-gray-500">
        * month so far. {anyEstimate && '~ = estimate: fees only show up when collected, so they are spread evenly over the days since the collection before. Amounts are saved daily from January 2027, so later months are measured. '}
        These are earnings only: the position itself also gains or loses with ETH and BNB.
      </p>
    </div>
  );
}
