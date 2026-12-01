import type { Inv, Reading, State } from './types';

export const inr = (n: number) => '₹' + n.toLocaleString('en-IN');

export class FeeNotAllowed extends Error {}
/** Last line of defence. Called before an email is queued and again before it is sent. */
export function assertFeeAllowed(fee: number, maxFee: number): void {
  if (!Number.isInteger(fee) || fee <= 0 || fee > maxFee) throw new FeeNotAllowed(`Fee ${fee} is not allowed (max ${maxFee})`);
}

export type EmailKind = 'invite' | 'reminder' | 'clarification' | 'answer' | 'counter' | 'confirmation' | 'decline_thanks' | 'polite_no'
  | 'close_unclear' | 'escalation' | 'creator_note';
export type Decision = {
  state: State; emails: EmailKind[]; fee?: number; agreed?: number; counter?: boolean; clarified?: boolean; unsubscribe?: boolean;
  rule: string; event: string; note?: string;
};

/** The whole negotiation table. Pure: reading in, decision out. */
export function decideReply(inv: Inv, r: Reading): Decision {
  const first = inv.creator_name;
  if (r.intent === 'unsubscribe')
    return { state: 'declined', emails: [], unsubscribe: true, rule: 'Asked not to be emailed → send nothing, never contact again', event: `${first} asked not to be emailed, so nothing more will be sent`, note: 'Asked not to be emailed' };

  if (r.extra_requests.length || r.intent === 'out_of_scope') {
    const what = [...new Set(r.extra_requests.map((e) => EXTRA_LABEL[e.type]))].join(', ') || 'a term the brief does not cover';
    return { state: 'escalated', emails: ['escalation', 'creator_note'], rule: `Asked about ${what}, which the brief does not cover → manager decides`, event: `${first} asked about ${what}, so it went to the manager`, note: `Asked about ${what}` };
  }
  if (r.intent === 'decline')
    return { state: 'declined', emails: ['decline_thanks'], rule: 'Clear no → thank them and close', event: `${first} said no`, note: 'Declined by the creator' };

  const { standard_fee: std, max_fee: max, offered_fee: offered } = inv;
  const confirm = (fee: number, rule: string): Decision => {
    assertFeeAllowed(fee, max);
    return { state: 'confirmed', emails: ['confirmation'], fee, agreed: fee, rule, event: `${first} confirmed at ${inr(fee)}` };
  };
  const fee = r.fee_named_inr;

  if ((r.intent === 'accept' || r.intent === 'counter') && fee !== null) {
    if (fee <= max) {
      const why = fee === offered ? 'is the offered fee'
        : fee < std ? `is below standard ${inr(std)}`
        : fee === std ? 'is the standard fee'
        : fee === max ? `is exactly max ${inr(max)}`
        : `is above standard ${inr(std)} and within max ${inr(max)}`;
      return confirm(fee, `${inr(fee)} ${why} → agreed`);
    }
    if (inv.counter_made)
      return { state: 'declined', emails: ['polite_no'], rule: `${inr(fee)} is above max ${inr(max)} and the one counter is used → polite no`, event: `${first} still asked for ${inr(fee)}, so it was closed with a polite no`, note: 'Asked for more than max after the counter' };
    assertFeeAllowed(max, max);
    return { state: 'countered', emails: ['counter'], fee: max, counter: true, rule: `${inr(fee)} is above max ${inr(max)} → one counter at exactly ${inr(max)}`, event: `${first} asked for ${inr(fee)}, so ${inr(max)} was offered once` };
  }
  if (r.intent === 'accept' && r.accepts_fee)
    return confirm(offered, `Clear yes to the offered ${inr(offered)} → agreed`);

  if (r.intent === 'counter' && inv.state === 'countered')
    return { state: 'declined', emails: ['polite_no'], rule: `Wants more than max ${inr(max)} after the one counter → polite no`, event: `${first} still wanted more, so it was closed with a polite no`, note: 'Asked for more than max after the counter' };

  if (inv.clarified)
    return { state: 'declined', emails: ['close_unclear'], rule: 'Still unclear after the one clarification → no', event: `${first}'s second reply was still unclear, so it was closed`, note: 'Unclear twice' };
  if (r.intent === 'question')
    return { state: 'clarifying', emails: ['answer'], fee: offered, clarified: true, rule: 'A question the roster answers → answer it and ask for a yes or no (uses the one clarification)', event: `${first} asked a question, which was answered from the roster` };
  return { state: 'clarifying', emails: ['clarification'], fee: offered, clarified: true, rule: 'No clear yes or no → ask once for clarification', event: `${first}'s reply was unclear, so one clarification was requested` };
}

export const EXTRA_LABEL: Record<string, string> = {
  exclusivity: 'exclusivity', usage_rights: 'content usage rights', deliverables: 'a change to the deliverables',
  deadline: 'a change to the deadline', payment_terms: 'payment terms', other: 'another term',
};

/** Silence: what happens when a timer fires or the campaign hits its hard close. */
export function decideTimer(inv: Inv, hardClose: boolean): Decision | null {
  const first = inv.creator_name;
  if (['confirmed', 'declined', 'no_response', 'escalated'].includes(inv.state)) return null;
  if (inv.state === 'clarifying' || inv.state === 'countered')
    return { state: 'declined', emails: [], rule: 'Silence after our last question → declined', event: `${first} did not answer ${inv.state === 'countered' ? 'the final offer' : 'the clarification'}, so it was closed`, note: 'Went quiet after our last email' };
  if (inv.state === 'invited' && !hardClose)
    return { state: 'reminded', emails: ['reminder'], fee: inv.offered_fee, rule: 'No reply to the invitation → one reminder', event: `No reply from ${first}, so one reminder was sent` };
  if (inv.state === 'queued' && !hardClose) return null;
  return { state: 'no_response', emails: [], rule: 'No reply after the reminder → no response', event: inv.state === 'queued' ? `The invitation to ${first} could not be sent in time` : `${first} never replied`, note: inv.state === 'queued' ? 'Invitation not sent before the hard close' : 'No reply' };
}

export const STATUS: Record<string, string> = { confirmed: 'CONFIRMED', declined: 'DECLINED', no_response: 'NO_RESPONSE', escalated: 'ESCALATED' };

export function summaryLine(i: Pick<Inv, 'invite_id' | 'state' | 'agreed_fee'>): string {
  return `${i.invite_id} | ${STATUS[i.state] ?? 'IN_PROGRESS'} | ${i.state === 'confirmed' ? i.agreed_fee : '-'}`;
}
export const summaryText = (list: Pick<Inv, 'invite_id' | 'state' | 'agreed_fee' | 'position'>[]) =>
  [...list].sort((a, b) => a.position - b.position).map(summaryLine).join('\n');
