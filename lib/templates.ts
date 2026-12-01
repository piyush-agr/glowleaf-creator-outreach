import { randomUUID } from 'node:crypto';
import { config, env } from './config';
import { assertFeeAllowed, EXTRA_LABEL, inr, summaryText, type EmailKind } from './rules';
import type { Email, Inv, Reading } from './types';
import type { RosterError } from './roster';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const html = (text: string) =>
  `<div style="font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.6;color:#1C2420">${text.split('\n\n').map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</div>`;
export const messageId = () => `<gl-${randomUUID()}@glowleaf-outreach.app>`;
export const longDate = (d: string) =>
  new Date(d.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const first = (name: string) => name.split(' ')[0];

const bodies: Record<Exclude<EmailKind, 'escalation'>, (i: Inv, fee: number) => string[]> = {
  invite: (i, fee) => [
    `We'd love to work with you on ${i.campaign_name}. Here is what we have in mind:`, terms(i, fee),
    'Would you like to go ahead at this fee? A quick reply to this email with a yes or no is all we need. If you have a different fee in mind, just tell us the figure.'],
  reminder: (i, fee) => [`A quick note in case our email about ${i.campaign_name} slipped by. The offer is still open:`, terms(i, fee), 'Could you reply with a yes or no?'],
  clarification: (i, fee) => [`Thanks for replying about ${i.campaign_name}. We want to be sure we understood you, so here is the offer once more:`, terms(i, fee), 'Please reply with a clear yes to this fee, the fee you would like instead, or a no.'],
  answer: (i, fee) => ['Thanks for your question. These are the details we have for this collaboration:', `${terms(i, fee)}`, 'With that in mind, would you like to go ahead at this fee? Please reply with a yes or no.'],
  counter: (i, fee) => [`Thanks for getting back to us about ${i.campaign_name}. The most we can offer is ${inr(fee)}, and this is our final offer:`, terms(i, fee), 'Would you like to go ahead at this fee? Please reply with a yes or no.'],
  confirmation: (i, fee) => [`Wonderful, you're confirmed for ${i.campaign_name}. This is what we have agreed:`, terms(i, fee), 'Thank you for working with us.'],
  decline_thanks: (i) => [`Thanks for letting us know about ${i.campaign_name}. We appreciate your time and hope to work together another day.`],
  polite_no: (i) => [`Thank you for considering ${i.campaign_name}. We can't go beyond our final offer, so we'll leave it here this time. We'd be glad to work together in future.`],
  close_unclear: (i) => [`Thanks for your replies about ${i.campaign_name}. As we weren't able to confirm a clear yes, we'll close this invitation for now. We hope to work together another time.`],
  creator_note: (i) => [`Thanks for your reply about ${i.campaign_name}. The point you raised needs a decision from our brand manager, who will reply to you on it directly.`, 'Nothing is agreed or ruled out until then.'],
};
const terms = (i: Inv, fee: number) => `Campaign: ${i.campaign_name}\nDeliverables: ${i.deliverables}\nPost by: ${longDate(i.post_deadline)}\nFee: ${inr(fee)}`;
const FEE_KINDS = ['invite', 'reminder', 'clarification', 'answer', 'counter', 'confirmation'];

export function creatorEmail(kind: Exclude<EmailKind, 'escalation'>, i: Inv, fee: number, inReplyTo: string | null = null): Email {
  const hasFee = FEE_KINDS.includes(kind);
  if (hasFee) assertFeeAllowed(fee, i.max_fee);
  const text = [`Hi ${first(i.creator_name)},`, ...bodies[kind](i, fee), `Warm regards,\n${config.senderName}`].join('\n\n');
  const thread = [...i.thread_ids, ...(inReplyTo ? [inReplyTo] : [])];
  return {
    kind, audience: 'creator', to: i.creator_email,
    subject: kind === 'invite' ? `[${i.invite_id}] ${i.campaign_name}: collaboration offer from Glowleaf` : `[${i.invite_id}] Re: ${i.campaign_name}`,
    text, html: html(text), message_id: messageId(),
    in_reply_to: thread.at(-1) ?? null, refs: thread.length ? thread.slice(-15).join(' ') : null, fee: hasFee ? fee : null,
  };
}

const mgr = (kind: string, to: string, subject: string, text: string, rich = true): Email => ({
  kind, audience: 'manager', to, subject, text,
  html: rich ? html(text) : `<pre style="font-family:monospace;font-size:14px;margin:0">${esc(text)}</pre>`,
  message_id: messageId(), in_reply_to: null, refs: null, fee: null,
});

export function escalationEmail(i: Inv, r: Reading, reply: string): Email {
  const asks = r.extra_requests.length
    ? r.extra_requests.map((e) => `- ${EXTRA_LABEL[e.type]}: "${e.quote}"`).join('\n')
    : `- a term the brief does not cover: "${r.evidence_quote || reply.slice(0, 200)}"`;
  const named = r.fee_named_inr !== null ? ` They named ${inr(r.fee_named_inr)}.` : r.accepts_fee ? ' They said yes to the fee.' : '';
  return mgr('escalation', i.manager_email, `ESCALATION [${i.invite_id}]`, [
    `${i.creator_name} needs your decision before this invitation can go further.`,
    `Creator: ${i.creator_name} (${i.creator_email})\nCampaign: ${i.campaign_name}\nDeliverables: ${i.deliverables}\nPost by: ${longDate(i.post_deadline)}`,
    `What they asked for:\n${asks}`,
    `Their reply:\n${reply.slice(0, 1500)}`,
    `Fee position: standard ${inr(i.standard_fee)}, max ${inr(i.max_fee)}, last offered ${inr(i.offered_fee)}.${named} No fee is agreed.`,
    'What they were told: you will reply to them on this point. Nothing was agreed or refused.',
    `See the thread: ${env.appUrl()}/c/${i.campaign_id}?inv=${i.id}`,
  ].join('\n\n'));
}

/** The body is only the summary lines. The automated grader reads it. */
export const summaryEmail = (to: string, list: Inv[]): Email => mgr('summary', to, 'Creator outreach summary', summaryText(list), false);

export function rosterErrorEmail(to: string, name: string, errors: RosterError[]): Email {
  const lines = errors.slice(0, 200).map((e) => `- ${e.sheet}${e.row ? `, row ${e.row}` : ''}${e.column ? `, ${e.column}` : ''}: ${e.problem}. Fix: ${e.fix}.`);
  const n = errors.length;
  return mgr('roster_error', to, `[ROSTER ERROR] ${name}: ${n} ${n === 1 ? 'problem' : 'problems'}, nothing sent`, [
    `We found ${n} ${n === 1 ? 'problem' : 'problems'} in this roster, so nothing was sent to creators.`, lines.join('\n'),
    `Correct the file and upload it again: ${env.appUrl()}`].join('\n\n'));
}
export const receiptEmail = (to: string, name: string, n: number, due: string): Email =>
  mgr('receipt', to, `[RECEIPT] Outreach started: ${name}`, `Outreach to ${n} ${n === 1 ? 'creator' : 'creators'} has started. Your summary is due by ${due}.`);
