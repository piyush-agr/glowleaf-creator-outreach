import { config, env } from './config';
import type { Db } from './db';
import { SendError, type InMail, type Mailer } from './mail';
import { AiUnavailable, type AiReader } from './ai';
import { bounceKind, isAutoReply, isUnsubscribe, senderVerified, regexReading, stripReply, verifyReading } from './reader';
import { assertFeeAllowed, decideReply, decideTimer, FeeNotAllowed, type Decision } from './rules';
import { creatorEmail, escalationEmail, longDate, summaryEmail } from './templates';
import { isTerminal, type Inbound, type Inv, type Reading } from './types';

export type Deps = { db: Db; mailer: Mailer; ai: AiReader; now: () => Date };
export type TickReport = { inbox: number; processed: number; timers: number; sent: number; settled: number; problems: string[] };

type Candidates = {
  by_header: { message_id: string; audience: string; invitation_id: string | null; campaign_id: string; kind: string }[];
  by_sender: { invitation_id: string; campaign_id: string; invite_id: string; open: boolean }[];
};
export type Match = { invitation_id: string | null; campaign_id: string | null; reason: string | null; related: boolean };

export const bareEmail = (e: string) => { const [l, d] = e.split('@'); return `${(l ?? '').split('+')[0]}@${d ?? ''}`; };

/** Headers, then invite ID plus sender in the newest open campaign, then a sender with exactly one open invitation. Never a guess. */
export function pickMatch(c: Candidates, subject: string, refIds: string[]): Match {
  const mine = [...refIds].reverse().map((id) => c.by_header.find((h) => h.message_id === id)).filter((h) => h !== undefined);
  const hit = mine.find((h) => h.audience === 'creator' && h.invitation_id);
  if (hit) return { invitation_id: hit.invitation_id, campaign_id: hit.campaign_id, reason: null, related: true };
  if (mine.length) return { invitation_id: null, campaign_id: mine[0].campaign_id, reason: 'A reply to an email we sent to the manager, not to a creator', related: true };
  const open = c.by_sender.filter((s) => s.open);
  const ids = [...subject.matchAll(/\[([^\[\]]{1,60})\]/g)].map((m) => m[1].trim().toLowerCase());
  if (ids.length) {
    const pick = (l: typeof open) => l.filter((s) => ids.includes(s.invite_id.toLowerCase()));
    for (const l of [pick(open), pick(c.by_sender)]) {
      const newest = l.filter((s) => s.campaign_id === l[0].campaign_id);
      if (newest.length === 1) return { invitation_id: newest[0].invitation_id, campaign_id: newest[0].campaign_id, reason: null, related: true };
    }
  }
  if (open.length === 1) return { invitation_id: open[0].invitation_id, campaign_id: open[0].campaign_id, reason: null, related: true };
  if (open.length > 1) return { invitation_id: null, campaign_id: null, reason: `This sender has ${open.length} open invitations and the email does not say which one`, related: true };
  if (c.by_sender.length) return { invitation_id: null, campaign_id: null, reason: 'This sender has no open invitation and the email does not say which one it is about', related: true };
  return { invitation_id: null, campaign_id: null, reason: 'The sender is not a creator on any roster', related: ids.some((i) => /^inv/i.test(i)) };
}

export async function ingest(d: Deps, m: InMail): Promise<boolean> {
  const from = m.from.toLowerCase();
  if (!from || from === env.gmail()) return false;
  const bounce = bounceKind(from, m.headers, m.subject, m.raw);
  // a bounce carries our original Message-ID somewhere in its report
  const refIds = bounce
    ? [...new Set(m.raw.match(/<gl-[0-9a-f-]{36}@glowleaf-outreach\.app>/g) ?? [])]
    : [...new Set([...m.refs, ...(m.in_reply_to ? [m.in_reply_to] : [])])];
  const c = await d.db.rpc<Candidates>('match_candidates', { p_ids: refIds, p_email: from, p_bare: bareEmail(from) });
  const match = bounce ? { ...pickMatch({ ...c, by_sender: [] }, '', refIds) }
    : pickMatch(m.junk || !senderVerified(m.headers, from) ? { ...c, by_sender: [] } : c, m.subject, refIds);
  // the inbox may hold private mail: anything unrelated to a roster is never stored
  if (!match.related || (bounce && !c.by_header.length)) return false;
  const text = stripReply(m.text);
  const auto = !bounce && isAutoReply(m.headers, m.subject, text);
  const unsub = !bounce && !auto && isUnsubscribe(text);
  const status = match.invitation_id ? 'received' : 'unmatched';
  const id = await d.db.rpc<string | null>('add_inbound', { p: {
    message_id: m.message_id, campaign_id: match.campaign_id, invitation_id: match.invitation_id, from_email: from, subject: m.subject,
    body_raw: m.text.slice(0, 20_000), body_text: text.slice(0, 8000), kind: bounce ?? (auto ? 'auto' : 'reply'),
    received_at: m.received_at.toISOString(), status, reason: match.reason } });
  // someone asking not to be emailed is honoured even when we cannot tell which invitation they mean
  if (id && unsub && !m.junk && senderVerified(m.headers, from) && !match.invitation_id && match.reason && !match.reason.startsWith('A reply to an email we sent to the manager'))
    await d.db.rpc('commit_step', { p: { dne: [from], inbound: { id, status: 'unmatched', reason: `${match.reason}. They asked not to be emailed, which was honoured` } }, p_now: d.now().toISOString() });
  return Boolean(id);
}

const step = (d: Deps, p: Record<string, unknown>) => d.db.rpc<boolean>('commit_step', { p, p_now: d.now().toISOString() });
const inMin = (d: Deps, m: number) => new Date(d.now().getTime() + m * 60_000).toISOString();

function buildEmails(inv: Inv, dec: Decision, reading: Reading | null, replyText: string, replyId: string | null) {
  return dec.emails.map((k) => k === 'escalation' ? escalationEmail(inv, reading!, replyText) : creatorEmail(k, inv, dec.fee ?? inv.offered_fee, replyId));
}

const patchFor = (d: Deps, inv: Inv, dec: Decision) => ({
  state: dec.state,
  ...(dec.state === 'countered' ? { offered_fee: dec.fee } : {}),
  ...(dec.agreed ? { agreed_fee: dec.agreed } : {}),
  ...(dec.counter ? { counter_made: true } : {}),
  ...(dec.clarified ? { clarified: true } : {}),
  ...(dec.note ? { note: dec.note } : {}),
  next_action_at: inMin(d, dec.state === 'reminded' ? inv.timers.no_response : inv.timers.silence),
});

const blankReading = (intent: Reading['intent'], quote: string): Reading =>
  ({ intent, fee_named_inr: null, accepts_fee: false, extra_requests: [], question: null, evidence_quote: quote, confidence: 1 });

async function processOne(d: Deps, m: Inbound): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const inv = await d.db.rpc<Inv>('get_invitation', { p_id: m.invitation_id });
    const common = { invitation_id: inv.id, expected_version: inv.version };
    const isUnsub = m.kind === 'reply' && isUnsubscribe(m.body_text);
    const dne = m.simulated ? [] : [...new Set([inv.creator_email, m.from_email])];

    if (m.kind === 'delay' || m.kind === 'auto') {
      const what = m.kind === 'auto' ? 'Automatic reply ignored, timers keep running' : 'Delivery is delayed, still waiting';
      if (await step(d, { ...common, inbound: { id: m.id, status: 'ignored', reason: what }, event: { type: m.kind, text: what } })) return;
      continue;
    }
    if (isTerminal(inv.state)) {
      const text = `A ${m.kind === 'bounce' ? 'bounce' : 'reply'} arrived after this was settled. It was logged and nothing changed`;
      if (await step(d, { ...common, inbound: { id: m.id, status: 'late', reason: isUnsub ? 'Arrived after the invitation was settled. They asked not to be emailed, which was honoured' : 'Arrived after the invitation was settled' },
        event: { type: 'late', text }, ...(isUnsub ? { dne } : {}) })) return;
      continue;
    }
    if (m.kind === 'bounce') {
      if (await step(d, { ...common, patch: { state: 'no_response', note: 'bounced' }, inbound: { id: m.id, status: 'processed', reason: 'bounced' },
        event: { type: 'bounce', text: `The email to ${inv.creator_name} bounced` } })) return;
      continue;
    }

    let reading: Reading, checks: string[] = [], source = 'code';
    if (isUnsub) reading = blankReading('unsubscribe', m.body_text.slice(0, 200));
    else if (!m.body_text.trim()) reading = blankReading('unclear', '');
    else {
      const closing = new Date(inv.hard_close_at).getTime() - d.now().getTime() < 60_000;
      try {
        // max_fee stays here: after a counter the AI is still told the standard fee
        const raw = await d.ai({ reply: m.body_text, offered_fee: inv.standard_fee, counter_made: inv.counter_made, deliverables: inv.deliverables, deadline: longDate(inv.post_deadline) });
        ({ reading, checks } = verifyReading(m.body_text, raw));
        source = 'ai';
      } catch (e) {
        if (!(e instanceof AiUnavailable)) throw e;
        if (m.attempts + 1 < config.aiMaxFailedTicks && !closing) {
          await d.db.rpc('defer_inbound', { p_id: m.id, p_until: new Date(d.now().getTime() + 20_000).toISOString() });
          return;
        }
        ({ reading, checks } = verifyReading(m.body_text, regexReading(m.body_text, inv.offered_fee)));
        source = 'fallback';
      }
    }
    let dec: Decision;
    try {
      dec = decideReply(inv, reading);
      const emails = buildEmails(inv, dec, reading, m.body_text, m.message_id);
      // a simulated unsubscribe closes this invitation only: anyone can press that button
      const listed = dec.unsubscribe && !m.simulated;
      const ok = await step(d, { ...common, patch: listed ? {} : patchFor(d, inv, dec), emails, inbound: { id: m.id, status: 'processed', reason: null },
        classification: { source, reading: { ...reading, checks }, rule: dec.rule }, event: listed ? null : { type: 'decision', text: dec.event }, ...(listed ? { dne } : {}) });
      if (ok) return;
    } catch (e) {
      if (!(e instanceof FeeNotAllowed)) throw e;
      if (await escalateFee(d, inv, e.message, m)) return;
    }
  }
}

async function escalateFee(d: Deps, inv: Inv, why: string, m: Inbound | null): Promise<boolean> {
  const r: Reading = { ...blankReading('out_of_scope', ''), extra_requests: [{ type: 'other', quote: `The fee guard stopped an email: ${why}` }] };
  return step(d, { invitation_id: inv.id, expected_version: inv.version, patch: { state: 'escalated', note: 'Stopped by the fee guard' },
    emails: [escalationEmail(inv, r, m?.body_text ?? ''), creatorEmail('creator_note', inv, inv.standard_fee, m?.message_id ?? null)],
    event: { type: 'fee_guard', text: 'The fee guard stopped an email, so this went to the manager' },
    ...(m ? { inbound: { id: m.id, status: 'processed', reason: null } } : {}) });
}

async function fireTimers(d: Deps, onlyHard: boolean): Promise<number> {
  const due = await d.db.rpc<Inv[]>('due_invitations', { p_now: d.now().toISOString(), p_only_hard: onlyHard, p_limit: config.timersPerTick });
  let n = 0;
  for (const inv of due) {
    const hard = new Date(inv.hard_close_at) <= d.now();
    const dec = decideTimer(inv, hard);
    if (!dec) continue;
    if (await step(d, { invitation_id: inv.id, expected_version: inv.version, patch: patchFor(d, inv, dec), emails: buildEmails(inv, dec, null, '', null),
      event: { type: 'timer', text: hard && isTerminal(dec.state) ? `Hard close reached. ${dec.event}` : dec.event } })) n++;
  }
  return n;
}

type OutRow = { id: string; campaign_id: string; invitation_id: string | null; kind: string; audience: string; to_email: string; subject: string; body_text: string; body_html: string;
  message_id: string; in_reply_to: string | null; refs: string | null; fee: number | null; attempts: number; max_fee: number | null };

export async function flushOutbox(d: Deps, deadline: number): Promise<{ sent: number; problems: string[] }> {
  if (!d.mailer.configured()) return { sent: 0, problems: ['Gmail is not configured, so emails are waiting in the queue'] };
  const problems: string[] = [];
  let sent = 0;
  const finish = (id: string, result: string, error: string | null, retrySec = 0) =>
    d.db.rpc('finish_outbound', { p_id: id, p_result: result, p_error: error, p_retry_at: new Date(d.now().getTime() + retrySec * 1000).toISOString(), p_now: d.now().toISOString() });

  // a crash between sending and recording leaves a row in "sending": ask Gmail whether it went
  for (const s of await d.db.rpc<{ id: string; message_id: string }[]>('stale_outbound', { p_before: new Date(d.now().getTime() - 180_000).toISOString() })) {
    try { await finish(s.id, (await d.mailer.wasSent(s.message_id)) ? 'sent' : 'retry', null); } catch { problems.push('Could not check the Sent folder'); break; }
  }
  // a tick that dies mid-batch strands at most this many rows
  for (let left = config.sendPerTick; left > 0 && Date.now() < deadline; left -= 5) {
    const rows = await d.db.rpc<OutRow[]>('claim_outbound', { p_limit: Math.min(5, left), p_cap: config.dailySendCap, p_now: d.now().toISOString() });
    if (!rows.length) break;
    for (const o of rows) {
      if (Date.now() > deadline) { await finish(o.id, 'retry', null); continue; }
      if (o.fee !== null) {
        try { assertFeeAllowed(o.fee, o.max_fee ?? 0); } catch (e) {
          await finish(o.id, 'failed', (e as Error).message);
          const inv = await d.db.rpc<Inv>('get_invitation', { p_id: o.invitation_id });
          if (!isTerminal(inv.state)) await escalateFee(d, inv, (e as Error).message, null);
          problems.push(`Fee guard stopped ${o.subject}`);
          continue;
        }
      }
      try {
        await d.mailer.send({ ...o, to: o.to_email });
        sent++;
        await finish(o.id, 'sent', null);
      } catch (e) {
        if (!(e instanceof SendError)) throw e;
        problems.push(`Sending failed: ${e.message.slice(0, 120)}`);
        if (e.outcome === 'never') await finish(o.id, 'retry', e.message.slice(0, 300), Math.min(900, 30 * 2 ** Math.min(o.attempts, 5)));
        else if (e.outcome === 'rejected') {
          await finish(o.id, 'failed', e.message.slice(0, 300));
          if (o.audience === 'creator' && o.invitation_id) {
            const inv = await d.db.rpc<Inv>('get_invitation', { p_id: o.invitation_id });
            if (!isTerminal(inv.state)) await step(d, { invitation_id: inv.id, expected_version: inv.version, patch: { state: 'no_response', note: 'bounced' },
              event: { type: 'bounce', text: `The email to ${inv.creator_name} was rejected` } });
          }
        }
        // unknown: stays in "sending" until the Sent folder has been checked
      }
    }
  }
  return { sent, problems };
}

export async function settle(d: Deps): Promise<number> {
  let n = 0;
  for (const id of await d.db.rpc<string[]>('ready_campaigns')) {
    const c = await d.db.rpc<{ invitations: Inv[] }>('campaign_view', { p_id: id });
    const managers = [...new Set(c.invitations.map((i) => i.manager_email))];
    const emails = managers.map((m) => summaryEmail(m, c.invitations.filter((i) => i.manager_email === m)));
    if (await d.db.rpc<boolean>('settle_campaign', { p_id: id, p_emails: emails, p_now: d.now().toISOString() })) n++;
  }
  return n;
}

/** Poll, process replies, fire timers, settle, send. Safe to run twice at once. */
export async function tick(d: Deps): Promise<TickReport> {
  const deadline = Date.now() + config.tickBudgetMs;
  const r: TickReport = { inbox: 0, processed: 0, timers: 0, sent: 0, settled: 0, problems: [] };
  let inboxOk = false;
  try {
    if (d.mailer.configured()) {
      try {
        const mails = await d.mailer.fetchNew(async (ids) => {
          const known = new Set(await d.db.rpc<string[]>('known_message_ids', { p_ids: ids }));
          const seen = await seenCache(d);
          return new Set(ids.filter((i) => !known.has(i) && !seen.has(i)));
        }, config.inboxPerTick);
        const skipped: string[] = [];
        for (const m of mails.sort((a, b) => +a.received_at - +b.received_at)) { if (await ingest(d, m)) r.inbox++; else skipped.push(m.message_id); }
        if (skipped.length) await remember(d, skipped);
        inboxOk = mails.length < config.inboxPerTick;
      } catch (e) { r.problems.push(`Inbox: ${(e as Error).message.slice(0, 120)}`); }
    } else r.problems.push('Gmail is not configured');

    const replies = await d.db.rpc<Inbound[]>('claim_inbound', { p_limit: config.repliesPerTick, p_now: d.now().toISOString(), p_lease_secs: 90 });
    for (let i = 0; i < replies.length && Date.now() < deadline - 10_000; i += 4)
      await Promise.all(replies.slice(i, i + 4).map(async (m) => {
        try { await processOne(d, m); r.processed++; } catch (e) { r.problems.push(`Reply: ${(e as Error).message.slice(0, 120)}`); }
      }));
    // if the inbox could not be read, a reply may be waiting: only the hard close may fire
    r.timers = await fireTimers(d, !inboxOk);
    r.settled = await settle(d);
    const f = await flushOutbox(d, deadline);
    r.sent = f.sent; r.problems.push(...f.problems);
    await d.db.rpc('set_state', { p_key: 'last_tick', p_value: { at: d.now().toISOString(), inbox_ok: inboxOk, ...r } });
  } finally { await d.mailer.close(); }
  return r;
}

// ids of unrelated mail, so it is downloaded once and its contents are never kept
const seenCache = async (d: Deps) => new Set((await d.db.rpc<string[] | null>('get_state', { p_key: 'unrelated_mail' })) ?? []);
const remember = async (d: Deps, ids: string[]) =>
  d.db.rpc('set_state', { p_key: 'unrelated_mail', p_value: [...new Set([...(await seenCache(d)), ...ids])].slice(-1500) });
