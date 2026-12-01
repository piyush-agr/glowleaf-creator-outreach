'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Download, FileSpreadsheet, Flag, Mail, MessageSquare, ScanSearch, ScrollText, Sparkles, Upload, UploadCloud, X } from 'lucide-react';
import { CampaignRows } from './campaign-list';
import { useDemo, useToast } from './shell';
import type { Listed } from './summary';
import { Empty, Skeleton, Trouble, usePoll } from './ui';
import type { RosterError } from '@/lib/roster';
import { SCRIPT } from '@/lib/sample-data';

type Rejected = { errors: RosterError[]; emailed_to: string[]; file: string };
const CHECKS = ['Opening the file', 'Finding both sheets', 'Checking every row', 'Checking emails, fees and dates'];
const STEPS = [[Upload, 'Upload', 'One Excel roster'], [ScanSearch, 'Check', 'Every row, all at once'], [Mail, 'Invite', 'Standard fee first'], [MessageSquare, 'Negotiate', 'Never above max'], [Flag, 'Escalate', 'New terms reach you'], [ScrollText, 'Summary', 'You hear back once']] as const;

export function Home() {
  const router = useRouter();
  const { demo, setDemo } = useDemo();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState<{ file: string; done: number } | null>(null);
  const [problem, setProblem] = useState('');
  const [rejected, setRejected] = useState<Rejected | null>(null);
  const [sample, setSample] = useState(false);
  const [inbox, setInbox] = useState('');
  const recent = usePoll<{ campaigns: Listed[] }>('/api/campaigns', 15000);

  async function send(file: File, forceDemo = false) {
    setProblem(''); setRejected(null); setBusy({ file: file.name, done: 0 });
    if (file.size > 2 * 1024 * 1024) { setBusy(null); return setProblem('The file is over the 2 MB limit'); }
    const tickUp = setInterval(() => setBusy((b) => b && { ...b, done: Math.min(CHECKS.length - 1, b.done + 1) }), 420);
    try {
      const form = new FormData();
      form.set('file', file);
      if (demo || forceDemo) form.set('demo', '1');
      const [r] = await Promise.all([fetch('/api/campaigns', { method: 'POST', body: form }), new Promise((ok) => setTimeout(ok, 1300))]);
      const b = await r.json().catch(() => null);
      clearInterval(tickUp);
      if (r.status === 201) {
        setBusy({ file: file.name, done: CHECKS.length });
        toast('Roster accepted. Invitations are going out.');
        setTimeout(() => router.push(`/c/${b.campaign_id}`), 550);
        return;
      }
      setBusy(null);
      if (r.status === 422 && b) { setRejected({ errors: b.errors, emailed_to: b.emailed_to, file: file.name }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      else setProblem(b?.message ?? 'The upload did not go through. Try again.');
    } catch { clearInterval(tickUp); setBusy(null); setProblem('The upload did not reach the server. Check your connection and try again.'); }
  }

  async function runSample() {
    const r = await fetch(`/api/sample?inbox=${encodeURIComponent(inbox.trim())}`);
    if (!r.ok) return toast('Enter a valid email address');
    setSample(false); setDemo(true);
    send(new File([await r.blob()], 'sample-roster.xlsx'), true);
  }

  if (rejected) return <Rejection r={rejected} again={() => { setRejected(null); setTimeout(() => input.current?.click(), 50); }} input={<input ref={input} type="file" accept=".xlsx,.xlsm" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send(f); }} />} />;

  return (
    <div className="space-y-12">
      <section className="on-dark relative overflow-hidden rounded-3xl bg-forest p-4 text-cream sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -left-16 top-10 h-72 w-56 rotate-[30deg] rounded-[100%_0_100%_0] bg-sage/25 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -right-10 -bottom-16 h-72 w-72 rounded-[0_100%_0_100%] bg-gold/20 blur-2xl" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h1 className="!font-display text-4xl leading-[1.1] sm:text-6xl">Lock every creator deal in <em className="soft !font-title">one upload</em></h1>
            <p className="mt-5 max-w-lg text-lg text-cream/90">Upload the roster. Glowleaf invites each creator, negotiates inside your limits and writes to you once, with everyone accounted for.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a className="btn btn-ghost" href="/glowleaf-template.xlsx" download><Download size={17} aria-hidden />Download template</a>
              <button className="btn btn-ghost" onClick={() => setSample(true)} disabled={!!busy}><Sparkles size={17} aria-hidden />Try the sample roster</button>
            </div>
          </div>
          <motion.div
            animate={drag ? { scale: [1.01, 1.03, 1.01] } : { scale: 1 }} transition={drag ? { repeat: Infinity, duration: 1.1 } : { duration: 0.2 }}
            onDragOver={(e) => { e.preventDefault(); if (!busy) setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f && !busy) send(f); }}
            className={`glass-dark flex min-h-[19rem] flex-col items-center justify-center gap-4 p-7 text-center ${drag ? '!bg-white/20' : ''}`}>
            <input ref={input} type="file" accept=".xlsx,.xlsm" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send(f); }} />
            <AnimatePresence mode="wait">
              {busy ? (
                <motion.div key="busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full max-w-xs text-left" role="status">
                  <motion.div initial={{ y: -30, scale: 1.4, opacity: 1 }} animate={{ y: 0, scale: 0.6, opacity: 0.9 }} transition={{ duration: 0.7 }} className="mx-auto mb-2 w-fit text-gold"><FileSpreadsheet size={46} aria-hidden /></motion.div>
                  <p className="mb-3 truncate text-center font-semibold">{busy.file}</p>
                  <ul className="space-y-2">{CHECKS.map((c, i) => (
                    <li key={c} className="flex items-center gap-2.5 text-sm"><span className={`grid h-5 w-5 place-items-center rounded-full ${i < busy.done ? 'bg-gold text-forest' : 'inner-chip'}`}>{i < busy.done ? <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }}><Check size={13} aria-hidden /></motion.span> : i === busy.done ? <i className="dot" /> : null}</span>{c}</li>
                  ))}</ul>
                </motion.div>
              ) : (
                <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="flex flex-col items-center gap-4">
                  <UploadCloud size={48} aria-hidden className="text-gold" />
                  <p className="text-xl font-semibold">{drag ? 'Drop it here' : 'Drag your roster here'}</p>
                  <button className="btn btn-primary !bg-cream !text-forest" onClick={() => input.current?.click()}><span className="btn-icon"><Upload size={16} aria-hidden /></span>Choose a file</button>
                  <p className="text-sm text-cream/80">.xlsx or .xlsm, up to 2 MB and 100 invitations{demo ? '. Demo timers are on.' : ''}</p>
                </motion.div>
              )}
            </AnimatePresence>
            {problem && <motion.p role="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl bg-[#FBE4E2] px-4 py-2 text-sm font-semibold text-[#8A1F1F]">{problem}</motion.p>}
          </motion.div>
        </div>
      </section>

      <section aria-label="How it works">
        <ol className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">{STEPS.map(([Icon, t, d], i) => (
          <motion.li key={t} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.07 }} className="card lift p-4">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-sage text-forest"><Icon size={17} aria-hidden /></span>
            <p className="mt-3 font-semibold"><span className="text-muted">{i + 1}. </span>{t}</p><p className="text-sm text-muted">{d}</p>
          </motion.li>
        ))}</ol>
      </section>

      <section>
        <h2 className="mb-4 text-2xl">Recent campaigns</h2>
        {recent.error && <div className="mb-3"><Trouble message={recent.error.message} retry={recent.reload} /></div>}
        {!recent.data ? !recent.error && <Skeleton rows={3} h={62} /> : recent.data.campaigns.length ? <CampaignRows items={recent.data.campaigns.slice(0, 5)} /> : <Empty title="No campaigns yet">Upload a roster above, or try the sample to see a full run in a few minutes.</Empty>}
      </section>

      <AnimatePresence>{sample && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-forest/45 p-4" onClick={() => setSample(false)} onKeyDown={(e) => e.key === 'Escape' && setSample(false)}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby="sample-title" initial={{ y: 20, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 20 }} onClick={(e) => e.stopPropagation()} className="glass w-full max-w-lg !bg-paper/90 p-6">
            <div className="flex items-start justify-between gap-3"><h2 id="sample-title" className="text-2xl">Try the sample roster</h2><button aria-label="Close" className="rounded-full p-2 hover:bg-sage" onClick={() => setSample(false)}><X size={18} /></button></div>
            <p className="mt-2 text-muted">Six creators, in demo mode. Every email is real and goes to tagged versions of the inbox you enter, so use one you own.</p>
            <form className="mt-4 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); runSample(); }}>
              <label className="text-sm font-semibold" htmlFor="inbox">Your email address</label>
              <input id="inbox" autoFocus required type="email" value={inbox} onChange={(e) => setInbox(e.target.value)} placeholder="you@gmail.com" className="rounded-xl border border-[#2F4A3C] bg-white px-4 py-3" />
              <button className="btn btn-primary self-start" type="submit"><span className="btn-icon"><Sparkles size={16} aria-hidden /></span>Start the sample</button>
            </form>
            <details className="mt-4 text-sm"><summary className="cursor-pointer font-semibold text-link">What to reply as each creator</summary><ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">{SCRIPT.map((s) => <li key={s}>{s}</li>)}</ol></details>
          </motion.div>
        </motion.div>
      )}</AnimatePresence>
    </div>
  );
}

function Rejection({ r, again, input }: { r: Rejected; again: () => void; input: React.ReactNode }) {
  const sheets = [...new Set(r.errors.map((e) => e.sheet))];
  let n = 0;
  return (
    <div className="space-y-6">
      {input}
      <motion.section role="alert" initial={{ opacity: 0, y: -30, scale: 1.04 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6 }} className="rounded-3xl border border-[#E5B5B0] bg-[#FBE4E2] p-6 text-[#8A1F1F] sm:p-8">
        <h1 className="!font-display text-4xl sm:text-5xl">Nothing was sent to creators</h1>
        <p className="mt-3">{r.file} has {r.errors.length} {r.errors.length === 1 ? 'problem' : 'problems'}. {r.emailed_to.length ? `We emailed the list to ${r.emailed_to.join(', ')}.` : 'We could not email anyone, so the list is below.'}</p>
        <button className="btn btn-primary mt-5" onClick={again}><span className="btn-icon"><Upload size={16} aria-hidden /></span>Upload a corrected file</button>
      </motion.section>
      {sheets.map((s) => (
        <section key={s}>
          <h2 className="mb-3 text-xl">{s === 'File' ? 'The file' : `${s} sheet`}</h2>
          <ul className="table-wrap divide-y divide-line">{r.errors.filter((e) => e.sheet === s).map((e, i) => (
            <motion.li key={i} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.35 + Math.min(n++, 25) * 0.06 }} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <span className="flex gap-1.5">{e.row && <span className="rounded-full bg-[#FBE4E2] px-2.5 py-1 font-mono text-xs font-semibold text-[#8A1F1F]">row {e.row}</span>}{e.column && <span className="rounded-full bg-cream px-2.5 py-1 font-mono text-xs">{e.column}</span>}</span>
              <span className="min-w-[14rem] flex-1"><span className="block font-semibold">{e.problem}</span><span className="text-sm text-muted">{e.fix}</span></span>
            </motion.li>
          ))}</ul>
        </section>
      ))}
    </div>
  );
}
