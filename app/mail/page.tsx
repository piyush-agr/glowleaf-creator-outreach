'use client';
import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { Inbox, Send } from 'lucide-react';
import { KIND } from '@/components/drawer';
import { announceSent } from '@/components/shell';
import { Block, dateIST, Empty, ErrorChip, rel, Skeleton, Trouble, usePoll } from '@/components/ui';

type Row = { id: string; campaign_id: string | null; campaign?: string; kind: string; to_email?: string; from_email?: string; subject: string; body_text: string; status: string; error?: string | null; reason?: string | null; simulated?: boolean; created_at?: string; sent_at?: string | null; received_at?: string };
type Mail = { sent: Row[]; inbox: Row[] };

export default function Page() {
  const { data, error, reload } = usePoll<Mail>('/api/mail', 5000);
  const health = usePoll<{ sent_24h: number | null; queued: number | null; daily_cap: number }>('/api/health', 30000).data;
  const [box, setBox] = useState<'sent' | 'inbox'>('sent');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const count = useRef<number | null>(null);
  useEffect(() => { if (!data) return; const n = data.sent.filter((m) => m.status === 'sent').length; if (count.current !== null && n > count.current) announceSent(); count.current = n; }, [data]);

  const all = data?.[box] ?? [];
  const rows = all.filter((m) => (!kind || m.kind === kind) && (!status || m.status === status) && (!q || `${m.subject} ${m.to_email ?? m.from_email}`.toLowerCase().includes(q.toLowerCase())));
  const current = rows.find((m) => m.id === pick) ?? rows[0];
  const capped = health && health.sent_24h !== null && health.sent_24h >= health.daily_cap;
  const select = 'paper rounded-full border border-line bg-paper px-3 py-2 text-sm';

  return (
    <div className="space-y-5">
      <Block tone="pine" title="Mail centre">Every email sent, plus replies that were late or could not be matched. Addresses are masked here.</Block>
      {error && <Trouble message={error.message} retry={reload} />}
      {capped && <div role="status" className="rounded-xl border border-[#E9C77B] bg-[#FBEBCF] px-4 py-3 text-[#7A4300]">The daily limit of {health.daily_cap} emails is reached. {health.queued} are waiting in the queue and go out as the limit frees up.</div>}
      <div className="flex flex-wrap items-center gap-2">
        {(['sent', 'inbox'] as const).map((b) => <button key={b} aria-pressed={box === b} onClick={() => { setBox(b); setKind(''); setStatus(''); setPick(null); }} className={`btn !min-h-10 ${box === b ? 'bg-cream text-forest' : 'btn-ghost'}`}>{b === 'sent' ? <Send size={15} aria-hidden /> : <Inbox size={15} aria-hidden />}{b === 'sent' ? 'Sent' : 'Inbox'} ({data?.[b].length ?? 0})</button>)}
        <select aria-label="Filter by kind" className={select} value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All kinds</option>{[...new Set(all.map((m) => m.kind))].map((k) => <option key={k} value={k}>{KIND[k] ?? k}</option>)}</select>
        <select aria-label="Filter by status" className={select} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{[...new Set(all.map((m) => m.status))].map((k) => <option key={k} value={k}>{k}</option>)}</select>
        <input aria-label="Search mail" placeholder="Search subject or address" className={`${select} min-w-[14rem] flex-1`} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!data ? !error && <Skeleton rows={6} /> : !rows.length ? <Empty title={box === 'sent' ? 'No emails yet' : 'Nothing unmatched or late'}>{box === 'sent' ? <Link className="link" href="/">Upload a roster to start sending</Link> : 'Replies that fit an open invitation show on the campaign page.'}</Empty> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <ul className="table-wrap max-h-[65vh] divide-y divide-line !overflow-y-auto">{rows.map((m) => (
            <motion.li layout="position" key={m.id} initial={{ opacity: 0, backgroundColor: '#DDDDBB' }} animate={{ opacity: 1, backgroundColor: 'rgba(221,221,187,0)' }} transition={{ duration: 0.9 }}>
              <button onClick={() => setPick(m.id)} aria-current={current?.id === m.id} className={`block w-full px-4 py-3 text-left hover:bg-cream ${current?.id === m.id ? 'bg-sage' : ''}`}>
                <span className="flex justify-between gap-2 text-xs text-muted"><span className="truncate">{box === 'sent' ? `To ${m.to_email}` : `From ${m.from_email}`}</span><span className="whitespace-nowrap">{dateIST(m.sent_at ?? m.received_at ?? m.created_at!)}</span></span>
                <span className="block truncate text-sm font-semibold">{m.subject}</span>
                <span className="mt-1 flex flex-wrap gap-1.5 text-xs"><span className="rounded-full bg-cream px-2 py-0.5">{KIND[m.kind] ?? m.kind}</span>{m.status === 'failed' ? <ErrorChip>failed</ErrorChip> : <span className="rounded-full border border-line px-2 py-0.5">{m.status}</span>}{m.reason && <span className="text-[#7A4300]">{m.reason}</span>}</span>
              </button>
            </motion.li>
          ))}</ul>
          {current && <motion.article key={current.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card self-start p-5">
            <h2 className="break-words text-xl">{current.subject}</h2>
            <p className="mt-1 text-sm text-muted">{box === 'sent' ? `To ${current.to_email}` : `From ${current.from_email}`} · {rel(current.sent_at ?? current.received_at ?? current.created_at!)}{current.simulated ? ' · simulated' : ''}</p>
            {current.reason && <p className="mt-2 rounded-lg bg-[#FBEBCF] px-3 py-2 text-sm text-[#7A4300]">Why: {current.reason}</p>}
            {current.error && <p className="mt-2"><ErrorChip>{current.error}</ErrorChip></p>}
            <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6">{current.body_text}</p>
            {current.campaign_id && <Link className="link mt-4 inline-block text-sm" href={`/c/${current.campaign_id}`}>Open {current.campaign ?? 'campaign'}</Link>}
          </motion.article>}
        </div>
      )}
    </div>
  );
}
