'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Check, ClockArrowDown, ClockAlert, Flag, X } from 'lucide-react';

export const EASE = [0.2, 0, 0, 1] as const;
export const inr = (n: number | null | undefined) => (n == null ? '-' : '₹' + n.toLocaleString('en-IN'));
const IST = { timeZone: 'Asia/Kolkata' } as const;
export const timeIST = (s: string) => new Date(s).toLocaleTimeString('en-IN', { ...IST, hour: '2-digit', minute: '2-digit', hour12: false });
export const dateIST = (s: string) => new Date(s).toLocaleString('en-IN', { ...IST, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
export const rel = (s: string, now = Date.now()) => {
  const d = new Date(s).getTime() - now, m = Math.round(Math.abs(d) / 60000);
  const w = m < 1 ? `${Math.max(0, Math.round(Math.abs(d) / 1000))} s` : m < 90 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`;
  return d >= 0 ? `in ${w}` : `${w} ago`;
};
export function useNow(ms = 1000) {
  const [now, set] = useState<number | null>(null);
  useEffect(() => { set(Date.now()); const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

/** Polls a JSON route. Keeps the last good data and reports trouble instead of crashing. */
export function usePoll<T>(url: string, ms = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      const b = await r.json().catch(() => null);
      if (!r.ok || !b) setError({ status: r.status, message: b?.message ?? 'The server did not answer as expected' });
      else { setData(b as T); setError(null); }
    } catch { setError({ status: 0, message: 'You seem to be offline, or the server is not reachable' }); }
  }, [url]);
  useEffect(() => {
    load();
    if (!ms) return;
    const t = setInterval(() => document.visibilityState === 'visible' && load(), ms);
    return () => clearInterval(t);
  }, [load, ms]);
  return { data, error, reload: load };
}

export const STATES: Record<string, { label: string; style: string; Icon?: typeof Check }> = {
  confirmed: { label: 'Confirmed', style: 'bg-[#E6F2C2] text-[#3A5A00]', Icon: Check },
  declined: { label: 'Declined', style: 'bg-[#EDE9E1] text-[#4A4640]', Icon: X },
  no_response: { label: 'No response', style: 'bg-[#E3EEF8] text-[#1E4A73]', Icon: ClockAlert },
  escalated: { label: 'Escalated', style: 'bg-[#FBEBCF] text-[#7A4300]', Icon: Flag },
  queued: { label: 'Queued', style: '' }, invited: { label: 'Invited', style: '' }, reminded: { label: 'Reminded', style: '' }, clarifying: { label: 'Clarifying', style: '' }, countered: { label: 'Countered', style: '' },
};
export function StatusChip({ state, layoutId }: { state: string; layoutId?: string }) {
  const s = STATES[state] ?? { label: state, style: 'bg-[#FBE4E2] text-[#8A1F1F]', Icon: AlertTriangle };
  return (
    <motion.span layout layoutId={layoutId} transition={{ duration: 0.25, ease: EASE }}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${s.style || 'border border-forest bg-white text-forest'}`}>
      {s.Icon ? (
        <motion.span key={state} initial={state === 'escalated' ? { rotate: 0 } : { scale: 0.4 }} animate={state === 'escalated' ? { rotate: [0, -22, 18, -10, 0] } : { scale: 1 }} transition={{ duration: 0.8 }} className="inline-flex"><s.Icon size={13} aria-hidden /></motion.span>
      ) : <span className="inline-flex gap-0.5" aria-hidden><i className="dot" /><i className="dot" /><i className="dot" /></span>}
      {s.label}
    </motion.span>
  );
}
export const ErrorChip = ({ children }: { children: ReactNode }) => <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FBE4E2] px-2.5 py-1 text-xs font-semibold text-[#8A1F1F]"><AlertTriangle size={13} aria-hidden />{children}</span>;

export function Roll({ value, format = (n: number) => String(n), from }: { value: number; format?: (n: number) => string; from?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(from ?? 0);
  const still = useReducedMotion();
  const fmt = useRef(format);
  fmt.current = format;
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (still) { node.textContent = fmt.current(value); prev.current = value; return; }
    const c = animate(prev.current, value, { duration: 0.8, ease: EASE, onUpdate: (v) => { node.textContent = fmt.current(Math.round(v)); } });
    prev.current = value;
    return () => { c.stop(); node.textContent = fmt.current(value); };
  }, [value, still]);
  return <span ref={ref}>{format(from ?? value)}</span>;
}

export const Skeleton = ({ rows = 4, h = 48 }: { rows?: number; h?: number }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ height: h }} />)}</div>
);
export const Trouble = ({ message, retry }: { message: string; retry?: () => void }) => (
  <motion.div role="alert" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E5B5B0] bg-[#FBE4E2] px-4 py-3 text-[#8A1F1F]">
    <AlertTriangle size={18} aria-hidden /><span className="flex-1">{message}. Showing what we last had.</span>
    {retry && <button className="btn btn-ghost !min-h-9" onClick={retry}>Try again</button>}
  </motion.div>
);
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center"><h3 className="text-xl">{title}</h3><div className="max-w-md text-muted">{children}</div></div>
);
export const Block = ({ tone, title, children, aside }: { tone: 'forest' | 'teal' | 'pine' | 'moss'; title: ReactNode; children?: ReactNode; aside?: ReactNode }) => (
  <header className={`on-dark relative overflow-hidden rounded-3xl p-3 text-cream backdrop-blur-md ${{ forest: 'bg-forest/55', teal: 'bg-teal/60', pine: 'bg-pine/55', moss: 'bg-moss/35' }[tone]}`}>
    <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-[60%_0_60%_0] bg-white/10 blur-xl" aria-hidden />
    <div className="glass-dark flex flex-wrap items-center justify-between gap-5 p-5 sm:p-7">
      <div className="min-w-0 basis-full md:basis-0 md:grow"><h1 className="text-3xl sm:text-4xl">{title}</h1><div className="mt-2 text-cream/90">{children}</div></div>
      {aside}
    </div>
  </header>
);
