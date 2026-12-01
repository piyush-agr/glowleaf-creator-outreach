export type State = 'queued' | 'invited' | 'reminded' | 'clarifying' | 'countered' | 'confirmed' | 'declined' | 'no_response' | 'escalated';
export const TERMINAL: State[] = ['confirmed', 'declined', 'no_response', 'escalated'];
export const isTerminal = (s: State) => TERMINAL.includes(s);

export type Extra = { type: 'exclusivity' | 'usage_rights' | 'deliverables' | 'deadline' | 'payment_terms' | 'other'; quote: string };
export type Intent = 'accept' | 'counter' | 'decline' | 'question' | 'unclear' | 'out_of_scope' | 'unsubscribe';
export type Reading = {
  intent: Intent; fee_named_inr: number | null; accepts_fee: boolean; extra_requests: Extra[];
  question: string | null; evidence_quote: string; confidence: number;
};
export type Inv = {
  id: string; campaign_id: string; invite_id: string; position: number; campaign_name: string; deliverables: string; post_deadline: string;
  manager_email: string; state: State; offered_fee: number; agreed_fee: number | null; counter_made: boolean; clarified: boolean;
  version: number; next_action_at: string | null; closed_at: string | null; note: string | null; last_event: string | null;
  creator_id: string; creator_name: string; creator_email: string; niche: string | null; standard_fee: number; max_fee: number;
  demo: boolean; timers: { reminder: number; no_response: number; silence: number; hard_close: number };
  hard_close_at: string; thread_ids: string[];
};
export type Email = {
  kind: string; audience: 'creator' | 'manager'; to: string; subject: string; text: string; html: string;
  message_id: string; in_reply_to: string | null; refs: string | null; fee: number | null;
};
export type Inbound = {
  id: string; message_id: string; campaign_id: string | null; invitation_id: string | null; from_email: string; subject: string;
  body_raw: string; body_text: string; kind: string; simulated: boolean; received_at: string; status: string; reason: string | null; attempts: number;
};
