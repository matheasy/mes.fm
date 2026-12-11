'use client';

import { useEffect, useState } from 'react';

/**
 * A panel on mes.fm/strategy that folds to one line (title + summary). The open / closed choice is kept
 * per panel in localStorage `mes-strategy:fold:<id>`; with no choice saved it starts open only when
 * `defaultOpen` (= today is the day that job is due and it is not done yet).
 */
export default function Fold({
  id,
  title,
  summary,
  defaultOpen,
  tone,
  right,
  children,
}: {
  id: string;
  title: string;
  summary?: React.ReactNode;
  defaultOpen: boolean;
  tone?: 'accent' | 'done';
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const key = `mes-strategy:fold:${id}`;
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem(key);
      setOpen(v === '1' ? true : v === '0' ? false : defaultOpen);
    } catch {
      setOpen(defaultOpen);
    }
  }, [key, defaultOpen]);
  const flip = () =>
    setOpen((o) => {
      const n = !o;
      try {
        localStorage.setItem(key, n ? '1' : '0');
      } catch {
        /* private browsing */
      }
      return n;
    });
  const isOpen = open ?? defaultOpen;
  return (
    <section id={id} className={`panel flex scroll-mt-20 flex-col gap-3 ${isOpen ? '' : 'py-2.5'} ${tone === 'accent' ? 'border-accent/70' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={flip} aria-expanded={isOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className={`inline-block w-3 shrink-0 text-xs text-gray-500 transition-transform ${isOpen ? 'rotate-90' : ''}`}>▶</span>
          <span className="stat-label shrink-0">{title}</span>
          {summary && <span className={`min-w-0 truncate text-sm ${tone === 'done' ? 'text-gain' : 'text-gray-300'}`}>{summary}</span>}
        </button>
        {isOpen && right}
      </div>
      {isOpen && children}
    </section>
  );
}
