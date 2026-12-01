'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Copy, Download, Flag, Leaf } from 'lucide-react';
import { Drawer } from './drawer';
import { announceSent, useToast } from './shell';
import { Block, dateIST, Empty, ErrorChip, inr, rel, Roll, Skeleton, StatusChip, timeIST, Trouble, useNow, usePoll } from './ui';
import type { CampaignView } from '@/lib/campaigns';
import type { Inv } from '@/lib/types';

const DONE = ['confirmed', 'declined', 'no_response', 'escalated'];

function nextAction(i: Inv, now: number) {
  if (DONE.includes(i.state)) return null;
  if (i.state === 'queued') return { label: 'Waiting to send', at: null };
  let at = i.next_action_at;
  let label = i.state === 'invited' ? 'Reminder' : i.state === 'reminded' ? 'No response' : 'Closes';
  if (i.hard_close_at && (!at || at > i.hard_close_at)) { at = i.hard_close_at; label = 'Hard close'; }
  if (!at) return { label: 'Waiting', at: null };
  return { label: new Date(at).getTime() <= now ? `${label} due` : `${label} at ${timeIST(at)}`, at };
}

function Ring({ c, now }: { c: CampaignView; now: number }) {
  const start = new Date(c.created_at).getTime(), end = new Date(c.hard_close_at ?? c.created_at).getTime();
  const settled = c.status === 'settled';
  const left = settled ? 0 : Math.max(0, Math.min(1, (end - now) / Math.max(1, end - start)));
  const s = Math.max(0, Math.round((end - now) / 1000));
  return (
    <div className="flex items-center gap-4">
      <div className="relative h-28 w-28">
        <svg viewBox="0 0 100 100" className="-rotate-90" aria-hidden><circle cx="50" cy="50" r="43" fill="none" stroke="rgb(255 255 255 / .18)" strokeWidth="7" />
          <motion.circle cx="50" cy="50" r="43" fill="none" stroke="#CBD88C" strokeWidth="7" strokeLinecap="round" initial={{ pathLength: 1 }} animate={{ pathLength: settled ? 1 : left }} transition={{ duration: 0.9, ease: 'linear' }} /></svg>
        <div className="absolute inset-0 grid place-items-center text-center">{settled ? <Check size={30} className="text-gold" aria-hidden /> : <span className="font-display text-xl tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>}</div>
      </div>
      <div><p className="text-sm text-cream/80">{settled ? 'All settled' : 'Summary due'}</p><p className="font-display text-3xl">{timeIST(settled && c.settled_at ? c.settled_at : c.hard_close_at!)}</p><p className="text-sm text-cream/80">{settled ? rel(c.settled_at!, now) : rel(c.hard_close_at!, now)}</p></div>
    </div>
  );
}

function Confetti() {
  const still = useReducedMotion();
  if (still) return null;
  return <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0">{Array.from({ length: 28 }, (_, i) => (
    <motion.span key={i} className="absolute" style={{ left: `${(i * 37) % 100}%`, color: ['#CBD88C', '#889063', '#CFBB99'][i % 3] }}
      initial={{ y: -30, rotate: 0, opacity: 1 }} animate={{ y: 380 + ((i * 53) % 260), rotate: (i % 2 ? 1 : -1) * 300, x: ((i % 5) - 2) * 40, opacity: 0 }} transition={{ duration: 1.2 + (i % 4) * 0.15, delay: (i % 7) * 0.05, ease: 'easeOut' }}><Leaf size={16 + (i % 3) * 5} /></motion.span>
  ))}</div>;
}

function SummaryPanel({ c, burst }: { c: CampaignView; burst: boolean }) {
  const toast = useToast();
  const mails = c.outbound.filter((o) => o.kind === 'summary');
  const [n, setN] = useState(0);
  const still = useReducedMotion();
  const total = mails.reduce((m, o) => Math.max(m, o.body_text.length), 0);
  useEffect(() => {
    if (still) { setN(total); return; }
    let i = 0;
    const t = setTimeout(() => { const k = setInterval(() => { i += 3; setN(i); if (i >= total) clearInterval(k); }, 20); }, burst ? 700 : 100);
    return () => clearTimeout(t);
  }, [total, still, burst]);
  if (!mails.length) return null;
  return (
    <motion.section layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-3" aria-label="Summary email">
      {burst && <Confetti />}
      {mails.map((m) => (
        <div key={m.id} className="rounded-2xl bg-forest p-5 text-cream">
          <div className="on-dark flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-xl">{m.subject}</h2><p className="text-sm text-cream/80">{m.status === 'sent' ? `Sent ${timeIST(m.sent_at!)}` : m.status} to {m.to_email}</p></div>
            <button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(m.body_text).then(() => toast('Summary copied'))}><Copy size={15} aria-hidden />Copy</button>
          </div>
          <pre className="mt-4 overflow-x-auto whitespace-pre font-mono text-sm leading-7 text-lime" aria-label={m.body_text}>{m.body_text.slice(0, n)}</pre>
        </div>
      ))}
    </motion.section>
  );
}

function Escalations({ c, openInv }: { c: CampaignView; openInv: (id: string) => void }) {
  const list = c.invitations.filter((i) => i.state === 'escalated');
  if (!list.length) return <Empty title="Nothing needs your decision">When a creator asks about exclusivity, ad usage or any other new term, it appears here.</Empty>;
  return <div className="space-y-4">{list.map((i) => {
    const asks = c.inbound.filter((m) => m.invitation_id === i.id).flatMap((m) => m.classification?.reading.extra_requests ?? []);
    const mail = c.outbound.find((o) => o.invitation_id === i.id && o.kind === 'escalation');
    return (
      <motion.article key={i.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-5">
        <div className="flex flex-wrap items-center gap-3"><span className="font-mono font-semibold">{i.invite_id}</span><h3 className="text-xl">{i.creator_name}</h3><StatusChip state="escalated" /><button className="btn btn-ghost ml-auto !min-h-9" onClick={() => openInv(i.id)}>Open thread</button></div>
        <h4 className="mt-4 font-semibold">What was asked</h4>
        {asks.length ? <ul className="mt-1 space-y-1">{asks.map((a, k) => <li key={k} className="flex flex-wrap gap-2"><span className="rounded-full bg-[#FBEBCF] px-2.5 py-0.5 text-xs font-semibold text-[#7A4300]">{a.type.replace('_', ' ')}</span><q>{a.quote}</q></li>)}</ul> : <p className="text-muted">{i.note ?? 'A term the brief does not cover'}</p>}
        {mail && <><h4 className="mt-4 font-semibold">Copy of the email to {mail.to_email}</h4><div className="mt-1 rounded-xl border border-line bg-cream p-4"><p className="font-mono text-sm font-semibold">{mail.subject}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{mail.body_text}</p></div></>}
      </motion.article>
    );
  })}</div>;
}

export function Workspace({ id }: { id: string }) {
  const { data: c, error, reload } = usePoll<CampaignView>(`/api/campaigns/${id}?view=full`, 5000);
  const now = useNow() ?? Date.now();
  const [openId, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<'board' | 'escalations'>('board');
  const [burst, setBurst] = useState(false);
  const [flash, setFlash] = useState<Record<string, number>>({});
  const seen = useRef<{ sent: number; settled: boolean; v: Record<string, string> } | null>(null);
  const close = useCallback(() => setOpen(null), []);

  useEffect(() => {
    const go = () => document.visibilityState === 'visible' && fetch(`/api/campaigns/${id}/tick`, { method: 'POST' }).catch(() => {});
    go(); const t = setInterval(go, 30000);
    const q = new URLSearchParams(location.search).get('inv'); if (q) setOpen(q);
    return () => clearInterval(t);
  }, [id]);

  useEffect(() => {
    if (!c) return;
    const sent = c.outbound.filter((o) => o.status === 'sent').length;
    const settled = c.outbound.some((o) => o.kind === 'summary');
    const v = Object.fromEntries(c.invitations.map((i) => [i.id, `${i.state}|${i.last_event}|${c.inbound.filter((m) => m.invitation_id === i.id).length}`]));
    const p = seen.current;
    if (p) {
      if (sent > p.sent) announceSent();
      if (settled && !p.settled) setBurst(true);
      const changed = c.invitations.filter((i) => p.v[i.id] !== v[i.id]).map((i) => i.id);
      if (changed.length) setFlash((f) => ({ ...f, ...Object.fromEntries(changed.map((k) => [k, Date.now()])) }));
    }
    seen.current = { sent, settled, v };
  }, [c]);

  if (!c) return error ? (error.status === 404 ? <Empty title="No such campaign"><a className="link" href="/">Upload a roster</a></Empty> : <Trouble message={error.message} retry={reload} />) : <div className="space-y-4"><Skeleton rows={1} h={180} /><Skeleton rows={6} /></div>;

  if (c.status === 'rejected') return (
    <div className="space-y-4"><Block tone="teal" title={c.name}>Rejected {dateIST(c.created_at)}. Nothing was sent to creators.</Block>
      <ul className="table-wrap divide-y divide-line">{(c.errors ?? []).map((e, i) => <li key={i} className="px-4 py-3"><ErrorChip>{e.sheet}{e.row ? ` · row ${e.row}` : ''}{e.column ? ` · ${e.column}` : ''}</ErrorChip> <b>{e.problem}.</b> <span className="text-muted">{e.fix}</span></li>)}</ul></div>
  );

  const counts = [['Confirmed', 'confirmed'], ['Declined', 'declined'], ['No response', 'no_response'], ['Escalated', 'escalated']].map(([l, s]) => [l, c.invitations.filter((i) => i.state === s).length] as const);
  const progress = c.invitations.filter((i) => !DONE.includes(i.state)).length;
  const esc = c.invitations.filter((i) => i.state === 'escalated').length;
  const waiting = c.outbound.filter((o) => o.status === 'queued' || o.status === 'failed');
  const current = c.invitations.find((i) => i.id === openId);

  return (
    <div className="space-y-5">
      {error && <Trouble message={error.message} retry={reload} />}
      <Block tone="teal" title={c.name} aside={<Ring c={c} now={now} />}>
        <p>Uploaded {dateIST(c.created_at)} ({rel(c.created_at, now)}){c.demo ? ' · demo campaign' : ''}</p>
        <dl className="mt-4 flex flex-wrap gap-2">{[...counts, ['In progress', progress] as const].map(([l, n]) => <div key={l} className="inner-chip flex items-baseline gap-2 px-4 py-1.5"><dd className="font-display text-3xl"><Roll value={n} /></dd><dt className="text-sm">{l}</dt></div>)}<div className="flex items-baseline gap-1.5 px-2 py-1.5 text-sm text-cream/80">of {c.invitations.length}</div></dl>
      </Block>
      {waiting.some((o) => /limit|5\.4\.5|Invalid login/i.test(o.error ?? '')) && <div role="status" className="rounded-xl border border-[#E9C77B] bg-[#FBEBCF] px-4 py-3 text-[#7A4300]">Gmail is holding some emails back. They stay queued and go out automatically.</div>}
      <SummaryPanel c={c} burst={burst} />
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="paper flex gap-1 rounded-full border border-line bg-paper p-1">{(['board', 'escalations'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`relative rounded-full px-4 py-2 text-sm font-semibold ${tab === t ? 'text-cream' : ''}`}>{tab === t && <motion.span layoutId="tab" className="absolute inset-0 rounded-full bg-forest" />}<span className="relative flex items-center gap-1.5">{t === 'board' ? 'Board' : <><Flag size={14} aria-hidden />Escalations ({esc})</>}</span></button>)}</div>
        <span className="ml-auto flex gap-2"><a className="btn btn-ghost !min-h-9" href={`/api/campaigns/${c.id}/export?format=xlsx`}><Download size={15} aria-hidden />xlsx</a><a className="btn btn-ghost !min-h-9" href={`/api/campaigns/${c.id}/export?format=csv`}><Download size={15} aria-hidden />csv</a></span>
      </div>
      {tab === 'escalations' ? <Escalations c={c} openInv={setOpen} /> : (
        <div className="table-wrap">
          <table className="board"><thead><tr><th>Invite</th><th>Creator</th><th>Offered → agreed</th><th>Status</th><th>Next action</th><th className="min-w-[16rem]">Latest</th></tr></thead>
            <tbody>{c.invitations.map((i, n) => {
              const next = nextAction(i, now);
              return (
                <motion.tr key={`${i.id}-${flash[i.id] ?? 0}`} initial={flash[i.id] ? { backgroundColor: '#DDDDBB' } : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, backgroundColor: 'rgba(221,221,187,0)' }} transition={flash[i.id] ? { duration: 1.2 } : { delay: Math.min(n, 15) * 0.04 }} className="cursor-pointer hover:!bg-cream" onClick={() => setOpen(i.id)}>
                  <td><button className="font-mono font-semibold text-link underline underline-offset-4" onClick={(e) => { e.stopPropagation(); setOpen(i.id); }} aria-label={`Open ${i.invite_id}, ${i.creator_name}`}>{i.invite_id}</button></td>
                  <td><span className="font-semibold">{i.creator_name}</span><br /><span className="text-muted">{i.niche}</span></td>
                  <td className="whitespace-nowrap tabular-nums">{inr(i.offered_fee)} → {i.agreed_fee != null ? <b className="text-[#3A5A00]"><Roll value={i.agreed_fee} from={i.standard_fee} format={inr} /></b> : '–'}</td>
                  <td><StatusChip state={i.state} /></td>
                  <td className="whitespace-nowrap">{next ? <>{next.label}{next.at && <><br /><span className="tabular-nums text-muted">{rel(next.at, now)}</span></>}</> : '–'}</td>
                  <td className="text-muted">{i.last_event}</td>
                </motion.tr>
              );
            })}</tbody></table>
        </div>
      )}
      <AnimatePresence>{current && <Drawer key={current.id} c={c} inv={current} close={close} reload={reload} />}</AnimatePresence>
    </div>
  );
}
