import { describe, expect, it } from 'vitest';
import { assertFeeAllowed, decideReply, decideTimer, FeeNotAllowed, summaryText } from '../lib/rules';
import { creatorEmail, escalationEmail, receiptEmail, rosterErrorEmail, summaryEmail } from '../lib/templates';
import type { Inv, State } from '../lib/types';
import { reading } from './helpers';

const inv = (state: State, o: Partial<Inv> = {}) => ({
  id: 'i', campaign_id: 'c', invite_id: 'INV-001', position: 0, campaign_name: 'Glow Serum Launch', deliverables: '1 Reel and 2 Stories', post_deadline: '2026-12-15', manager_email: 'm@example.com',
  state, offered_fee: 10000, agreed_fee: null, counter_made: false, clarified: false, version: 0, creator_name: 'Riya Kapoor', creator_email: 'r@example.com', standard_fee: 10000, max_fee: 14000,
  timers: { reminder: 30, no_response: 30, silence: 30, hard_close: 110 }, thread_ids: [], ...o }) as Inv;
const R = (intent: string, fee: number | null = null, o = {}) => reading({ intent: intent as never, fee_named_inr: fee, accepts_fee: intent === 'accept', evidence_quote: 'x', ...o });
const countered = () => inv('countered', { offered_fee: 14000, counter_made: true });
const clarifying = (o = {}) => inv('clarifying', { clarified: true, ...o });
const exclusivity = { extra_requests: [{ type: 'exclusivity' as const, quote: 'exclusive' }] };

describe('replies', () => {
  const rows: [string, Inv, ReturnType<typeof R>, State, string[], number?][] = [
    ['accept, no fee', inv('invited'), R('accept'), 'confirmed', ['confirmation'], 10000],
    ['accept, offered fee', inv('reminded'), R('accept', 10000), 'confirmed', ['confirmation'], 10000],
    ['within max', inv('invited'), R('counter', 12000), 'confirmed', ['confirmation'], 12000],
    ['exactly max', inv('reminded'), R('counter', 14000), 'confirmed', ['confirmation'], 14000],
    ['asks for less', inv('invited'), R('counter', 8000), 'confirmed', ['confirmation'], 8000],
    ['above max', inv('invited'), R('counter', 14001), 'countered', ['counter'], 14000],
    ['accepts but at above max', inv('reminded'), R('accept', 20000), 'countered', ['counter'], 14000],
    ['countered: yes', countered(), R('accept'), 'confirmed', ['confirmation'], 14000],
    ['countered: lower', countered(), R('counter', 13000), 'confirmed', ['confirmation'], 13000],
    ['countered: still more', countered(), R('counter', 15000), 'declined', ['polite_no']],
    ['countered: wants more, no figure', countered(), R('counter'), 'declined', ['polite_no']],
    ['countered: unclear gets its one clarification', countered(), R('unclear'), 'clarifying', ['clarification'], 14000],
    ['question', inv('invited'), R('question'), 'clarifying', ['answer'], 10000],
    ['unclear', inv('reminded'), R('unclear'), 'clarifying', ['clarification'], 10000],
    ['wants more, no figure', inv('invited'), R('counter'), 'clarifying', ['clarification'], 10000],
    ['clarifying: unclear', clarifying(), R('unclear'), 'declined', ['close_unclear']],
    ['clarifying: question', clarifying(), R('question'), 'declined', ['close_unclear']],
    ['clarifying: yes', clarifying(), R('accept'), 'confirmed', ['confirmation'], 10000],
    ['clarifying: above max, first time', clarifying(), R('counter', 20000), 'countered', ['counter'], 14000],
    ['clarifying after a counter: above max', clarifying({ counter_made: true, offered_fee: 14000 }), R('counter', 20000), 'declined', ['polite_no']],
    ['clarifying after a counter: yes', clarifying({ counter_made: true, offered_fee: 14000 }), R('accept'), 'confirmed', ['confirmation'], 14000],
  ];
  it.each(rows)('%s', (_, i, r, state, emails, fee) => { const d = decideReply(i, r); expect([d.state, d.emails]).toEqual([state, emails]); if (fee) expect(d.fee).toBe(fee); });
  it.each<State>(['invited', 'reminded', 'clarifying', 'countered'])('decline, extras, out of scope and unsubscribe from %s', (s) => {
    expect(decideReply(inv(s), R('decline'))).toMatchObject({ state: 'declined', emails: ['decline_thanks'] });
    expect(decideReply(inv(s), R('accept', 10000, exclusivity))).toMatchObject({ state: 'escalated', emails: ['escalation', 'creator_note'] });
    expect(decideReply(inv(s), R('out_of_scope'))).toMatchObject({ state: 'escalated' });
    expect(decideReply(inv(s), R('unsubscribe', null, exclusivity))).toMatchObject({ state: 'declined', emails: [], unsubscribe: true });
  });
  it('no reading of any kind ever produces a fee above max', () => {
    for (const s of ['invited', 'reminded', 'clarifying', 'countered'] as State[]) for (const cm of [true, false]) for (const it of ['accept', 'counter', 'question', 'unclear']) for (const f of [null, 1, 10000, 14000, 14001, 50000, 1e9]) {
      const d = decideReply(inv(s, { counter_made: cm, offered_fee: cm ? 14000 : 10000 }), R(it, f));
      expect(d.fee ?? 0).toBeLessThanOrEqual(14000); expect(d.agreed ?? 0).toBeLessThanOrEqual(14000);
    }
  });
});

describe('timers', () => {
  it.each<[State, boolean, State | null, string[]]>([
    ['queued', false, null, []], ['invited', false, 'reminded', ['reminder']], ['reminded', false, 'no_response', []], ['clarifying', false, 'declined', []], ['countered', false, 'declined', []],
    ['queued', true, 'no_response', []], ['invited', true, 'no_response', []], ['reminded', true, 'no_response', []], ['clarifying', true, 'declined', []], ['countered', true, 'declined', []],
    ['confirmed', true, null, []], ['declined', true, null, []], ['no_response', true, null, []], ['escalated', true, null, []],
  ])('%s, hard close %s', (s, h, want, emails) => { const d = decideTimer(inv(s), h); expect(d?.state ?? null).toBe(want); if (d) expect(d.emails).toEqual(emails); });
});

it('fee guard', () => {
  expect(() => assertFeeAllowed(14000, 14000)).not.toThrow();
  for (const f of [14001, 0, -1, 1.5, NaN]) expect(() => assertFeeAllowed(f, 14000)).toThrow(FeeNotAllowed);
  expect(() => creatorEmail('counter', inv('invited'), 14001)).toThrow(FeeNotAllowed);
});

it('summary is exactly the lines, in sheet order', () => {
  const l = [['INV-002', 'declined', null, 1], ['INV-001', 'confirmed', 12000, 0], ['INV-004', 'escalated', null, 3], ['INV-003', 'no_response', null, 2]].map(([invite_id, state, agreed_fee, position]) => ({ invite_id, state, agreed_fee, position }) as never);
  const want = 'INV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -\nINV-003 | NO_RESPONSE | -\nINV-004 | ESCALATED | -';
  expect(summaryText(l)).toBe(want); expect(summaryEmail('m@example.com', l).text).toBe(want);
});

it('subjects', () => {
  const i = inv('invited');
  expect(creatorEmail('invite', i, 10000).subject).toBe('[INV-001] Glow Serum Launch: collaboration offer from Glowleaf');
  for (const k of ['reminder', 'clarification', 'answer', 'counter', 'confirmation', 'decline_thanks', 'polite_no', 'close_unclear', 'creator_note'] as const) expect(creatorEmail(k, i, 10000).subject).toBe('[INV-001] Re: Glow Serum Launch');
  expect(escalationEmail(i, R('out_of_scope'), 'hi').subject).toBe('ESCALATION [INV-001]');
  expect(summaryEmail('m@x.in', [i]).subject).toBe('Creator outreach summary');
  expect(rosterErrorEmail('m@x.in', 'Glow', [{ sheet: 'A', row: 1, column: 'b', problem: 'p', fix: 'f' }]).subject).toBe('[ROSTER ERROR] Glow: 1 problem, nothing sent');
  expect(rosterErrorEmail('m@x.in', 'Glow', Array(3).fill({ sheet: 'A', row: 1, column: 'b', problem: 'p', fix: 'f' })).subject).toBe('[ROSTER ERROR] Glow: 3 problems, nothing sent');
  expect(receiptEmail('m@x.in', 'Glow', 2, 'x').subject).toBe('[RECEIPT] Outreach started: Glow');
});

it('email contents', () => {
  const i = inv('invited', { max_fee: 14000, thread_ids: ['<a@x>', '<b@x>'] });
  const m = creatorEmail('confirmation', i, 12000, '<in@x>');
  expect(m.text).toContain('Hi Riya,'); for (const s of ['₹12,000', '1 Reel and 2 Stories', '15 December 2026', 'Glow Serum Launch']) { expect(m.text).toContain(s); expect(m.html).toContain(s); }
  expect(m.in_reply_to).toBe('<in@x>'); expect(m.refs).toBe('<a@x> <b@x> <in@x>');
  for (const k of ['invite', 'reminder', 'clarification', 'answer'] as const) expect(creatorEmail(k, i, 10000).text).not.toMatch(/14,?000/);
  const e = escalationEmail(i, R('accept', 12000, exclusivity), 'Yes to 12000 if exclusive');
  for (const s of ['Riya Kapoor', 'r@example.com', 'exclusivity', '"exclusive"', '₹10,000', '₹14,000', 'Nothing was agreed or refused', '/c/c?inv=i']) expect(e.text).toContain(s);
  expect(creatorEmail('invite', inv('queued', { campaign_name: '<b>x</b>' }), 1).html).not.toContain('<b>');
});
