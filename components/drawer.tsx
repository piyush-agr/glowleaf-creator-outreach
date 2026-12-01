'use client';
import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Bot, Scale, Send, X } from 'lucide-react';
import { useToast } from './shell';
import { dateIST, ErrorChip, inr, StatusChip, timeIST } from './ui';
import type { CampaignView } from '@/lib/campaigns';
import type { Inv } from '@/lib/types';

type In = CampaignView['inbound'][number];
const INTENT: Record<string, string> = { accept: 'Accepts', counter: 'Asks for a different fee', decline: 'Declines', question: 'Asks a question', unclear: 'Unclear', out_of_scope: 'Asks for something outside the brief', unsubscribe: 'Asks not to be emailed' };
const SOURCE: Record<string, string> = { ai: 'Read by the AI', fallback: 'Read by the backup reader (AI unavailable)', code: 'Read by code' };
export const KIND: Record<string, string> = { invite: 'Invitation', reminder: 'Reminder', clarification: 'Clarification', answer: 'Answer', counter: 'Final offer', confirmation: 'Confirmation', decline_thanks: 'Thank-you', polite_no: 'Polite no', close_unclear: 'Close', creator_note: 'Note to creator', escalation: 'Escalation to manager', summary: 'Summary', roster_error: 'Roster error', receipt: 'Receipt' };

function Highlight({ text, quote }: { text: string; quote: string }) {
  const i = quote ? text.toLowerCase().indexOf(quote.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<motion.mark initial={{ backgroundColor: 'rgba(233,199,123,0)' }} animate={{ backgroundColor: 'rgba(233,199,123,0.7)' }} transition={{ delay: 0.7, duration: 0.6 }} className="rounded px-0.5">{text.slice(i, i + quote.length)}</motion.mark>{text.slice(i + quote.length)}</>;
}

function Reading({ m }: { m: In }) {
  const c = m.classification!;
  const r = c.reading;
  const line = (i: number) => ({ initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.15 + i * 0.18 } });
  return (
    <div className="ml-6 mt-2 rounded-xl border border-line bg-paper p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold"><Bot size={15} aria-hidden />How it was read</p>
      <motion.p {...line(0)} className="mt-2"><span className="text-muted">Intent: </span><b>{INTENT[r.intent] ?? r.intent}</b></motion.p>
      <motion.p {...line(1)} className="mt-1 flex flex-wrap items-center gap-2"><span className="text-muted">Fee found:</span>{r.fee_named_inr != null ? <span className="rounded-full bg-sage px-2.5 py-0.5 font-mono font-semibold text-forest">{inr(r.fee_named_inr)}</span> : <span>none named</span>}
        {r.extra_requests?.map((e, i) => <span key={i} className="rounded-full bg-[#FBEBCF] px-2.5 py-0.5 font-semibold text-[#7A4300]">{e.type.replace('_', ' ')}</span>)}</motion.p>
      {r.evidence_quote && <motion.p {...line(2)} className="mt-1"><span className="text-muted">Evidence: </span><q><mark className="bg-gold/60">{r.evidence_quote}</mark></q></motion.p>}
      <motion.p {...line(3)} className="mt-1 text-muted">Confidence {Math.round((r.confidence ?? 0) * 100)}% · {SOURCE[c.source] ?? c.source}{r.checks?.length ? ` · ${r.checks.join('. ')}` : ''}</motion.p>
      <motion.p {...line(4)} className="mt-2 flex gap-2 rounded-lg bg-forest px-3 py-2 text-cream"><Scale size={16} className="mt-0.5 shrink-0 text-gold" aria-hidden /><span><b className="text-gold">Rule applied: </b>{c.rule}</span></motion.p>
    </div>
  );
}

export function Drawer({ c, inv, close, reload }: { c: CampaignView; inv: Inv; close: () => void; reload: () => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'Tab' && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled),textarea,a[href],summary')];
        if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === panel.current)) { e.preventDefault(); f.at(-1)?.focus(); }
        else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0]?.focus(); }
      }
    };
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; back?.focus(); };
  }, [close]);

  const items = [
    ...c.outbound.filter((o) => o.invitation_id === inv.id).map((o) => ({ at: o.sent_at ?? o.created_at, out: o, in: null })),
    ...c.inbound.filter((m) => m.invitation_id === inv.id).map((m) => ({ at: m.received_at, out: null, in: m })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  async function reply() {
    setSending(true);
    const r = await fetch(`/api/campaigns/${c.id}/reply`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ invitation_id: inv.id, text }) }).catch(() => null);
    setSending(false);
    if (r?.status === 202) { setText(''); toast('Simulated reply received. Reading it now.'); setTimeout(reload, 1500); setTimeout(reload, 4000); }
    else toast('The reply did not go through. Try again.');
  }
  const done = ['confirmed', 'declined', 'no_response', 'escalated'].includes(inv.state);

  return (
    <motion.div className="fixed inset-0 z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="absolute inset-0 bg-black/50" onClick={close} initial={{ backdropFilter: 'blur(0px)' }} animate={{ backdropFilter: 'blur(5px)' }} />
      <motion.div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Conversation for ${inv.invite_id}`}
        initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
        className="glass paper absolute inset-y-0 right-0 flex w-full max-w-xl flex-col !rounded-none !bg-cream/95 sm:!rounded-l-3xl">
        <header className="flex items-start justify-between gap-3 border-b border-line p-4">
          <div className="min-w-0"><p className="font-mono text-sm font-semibold text-link">{inv.invite_id}</p><h2 className="text-2xl">{inv.creator_name}</h2><p className="break-all text-sm text-muted">{inv.creator_email}</p>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm"><StatusChip state={inv.state} /><span>Standard {inr(inv.standard_fee)} · max {inr(inv.max_fee)}</span></p></div>
          <button aria-label="Close conversation" onClick={close} className="rounded-full p-2 hover:bg-sage"><X size={20} /></button>
        </header>
        <ol className="flex-1 space-y-4 overflow-y-auto p-4">
          {inv.note && <li className="rounded-xl bg-paper px-3 py-2 text-sm text-muted">{inv.note}</li>}
          {items.map(({ at, out, in: m }) => out ? (
            <motion.li key={out.id} initial={{ opacity: 0, scale: 0.92, x: 14 }} animate={{ opacity: 1, scale: 1, x: 0 }} className={`ml-8 rounded-2xl rounded-br-sm p-3 text-sm ${out.audience === 'manager' ? 'border border-[#E9C77B] bg-[#FBEBCF]' : 'bg-forest text-cream'} ${out.status === 'cancelled' ? 'opacity-50' : ''}`}>
              <p className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold opacity-90"><span>{KIND[out.kind] ?? out.kind}{out.audience === 'manager' ? ` → ${out.to_email}` : ''}</span><span>{out.status === 'sent' ? timeIST(at) : out.status}</span></p>
              <p className="mt-1 break-words font-semibold">{out.subject}</p>
              <details open={items.length < 3}><summary className="cursor-pointer text-xs underline underline-offset-2">Message</summary><p className="mt-1 whitespace-pre-wrap break-words">{out.body_text}</p></details>
              {out.error && out.status !== 'sent' && <p className="mt-1"><ErrorChip>{out.error}</ErrorChip></p>}
            </motion.li>
          ) : (
            <motion.li key={m!.id} initial={{ opacity: 0, scale: 0.85, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 360, damping: 26 }}>
              <div className="mr-8 rounded-2xl rounded-bl-sm border border-line bg-white p-3 text-sm">
                <p className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-muted"><span>{inv.creator_name}{m!.simulated && <span className="ml-2 rounded-full bg-[#E3EEF8] px-2 py-0.5 text-[#1E4A73]">simulated</span>}{m!.kind !== 'reply' && ` · ${m!.kind}`}</span><span>{dateIST(at)}</span></p>
                <p className="mt-1 whitespace-pre-wrap break-words"><Highlight text={m!.body_text || '(empty)'} quote={m!.classification?.reading.evidence_quote ?? ''} /></p>
                {m!.reason && <p className="mt-1 text-xs font-semibold text-[#1E4A73]">{m!.reason}</p>}
                {['received', 'pending_ai'].includes(m!.status) && <p className="mt-1 flex items-center gap-1 text-xs text-muted"><i className="dot" /><i className="dot" /><i className="dot" />{m!.status === 'pending_ai' ? 'Waiting for the AI, will retry' : 'Reading'}</p>}
              </div>
              {m!.classification && <Reading m={m!} />}
            </motion.li>
          ))}
        </ol>
        {c.demo && (
          <form className="border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); reply(); }}>
            <label htmlFor="sim" className="text-sm font-semibold">Reply as creator <span className="rounded-full bg-[#E3EEF8] px-2 py-0.5 text-xs text-[#1E4A73]">simulated</span></label>
            {done && <p className="text-xs text-muted">This invitation is settled, so a reply will be logged as late.</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">{['Yes, happy to do it', `Could you do ${inv.max_fee}?`, `My rate is ${inv.max_fee * 2}`, 'Yes, if I get exclusivity', 'Hmm, not sure yet', 'No thanks'].map((s) => <button type="button" key={s} onClick={() => setText(s)} className="rounded-full border border-forest bg-white px-3 py-1 text-xs font-semibold">{s}</button>)}</div>
            <div className="mt-2 flex gap-2"><textarea id="sim" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000} placeholder="Type what the creator would say" className="flex-1 rounded-xl border border-forest bg-white p-2 text-sm" />
              <button className="btn btn-primary self-end" disabled={!text.trim() || sending}><span className="btn-icon"><Send size={15} aria-hidden /></span>Send</button></div>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
}
