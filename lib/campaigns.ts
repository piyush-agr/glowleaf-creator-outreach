import { createHash, randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { config, env } from './config';
import type { Db } from './db';
import { readRoster, type RosterError } from './roster';
import { STATUS, summaryLine, summaryText } from './rules';
import { creatorEmail, receiptEmail, rosterErrorEmail } from './templates';
import { messageId } from './templates';
import { isUnsubscribe } from './reader';
import type { Email, Inbound, Inv, Reading } from './types';

export type CampaignView = {
  id: string; name: string; file_name: string | null; status: 'active' | 'settled' | 'rejected'; demo: boolean; errors: RosterError[] | null;
  created_at: string; hard_close_at: string | null; settled_at: string | null; invitations: Inv[];
  outbound: (Omit<Email, 'to' | 'text' | 'html'> & { id: string; invitation_id: string | null; to_email: string; body_text: string; status: string; error: string | null; created_at: string; sent_at: string | null })[];
  inbound: (Inbound & { classification: { source: string; reading: Reading & { checks: string[] }; rule: string } | null })[];
  events: { id: number; invitation_id: string | null; type: string; text: string; at: string }[];
};

export type UploadResult = { status: number; body: Record<string, unknown> };

export async function upload(db: Db, file: Buffer, fileName: string, demo: boolean, now: Date): Promise<UploadResult> {
  const roster = await readRoster(file, now);
  const id = randomUUID();
  const baseName = roster.campaignName ?? (fileName || 'roster');
  if (roster.errors.length) {
    const to = roster.managerEmails.length ? roster.managerEmails : env.alert() ? [env.alert()] : [];
    const emails = to.map((t) => rosterErrorEmail(t, baseName, roster.errors));
    let recorded = true;
    try {
      await db.rpc('create_campaign', { p: { id, name: baseName, file_name: fileName, status: 'rejected', demo, errors: roster.errors.slice(0, 500), emails }, p_now: now.toISOString() });
    } catch { recorded = false; }
    return { status: 422, body: { status: 'rejected', message: 'Nothing was sent to creators', errors: roster.errors, emailed_to: recorded ? to : [], campaign_id: recorded ? id : null } };
  }
  const timers = demo ? config.demoTimers : config.timers;
  const due = new Date(now.getTime() + timers.hard_close * 60_000);
  const invitations = roster.invitations.map((i, n) => {
    const c = roster.creators.find((x) => x.creator_id === i.creator_id)!;
    const inv = { invite_id: i.invite_id, campaign_name: i.campaign, deliverables: i.deliverables, post_deadline: i.post_deadline,
      creator_name: c.name, creator_email: c.email, max_fee: c.max_fee, thread_ids: [] as string[] } as unknown as Inv;
    return { id: randomUUID(), invite_id: i.invite_id, creator_id: i.creator_id, position: n, campaign_name: i.campaign, deliverables: i.deliverables,
      post_deadline: i.post_deadline, manager_email: i.manager_email, offered_fee: c.standard_fee, email: creatorEmail('invite', inv, c.standard_fee) };
  });
  const emails = config.sendReceipt ? roster.managerEmails.map((m) => receiptEmail(m, baseName, invitations.length, due.toISOString())) : [];
  // creators nobody invited are ignored
  const used = new Set(invitations.map((i) => i.creator_id));
  await db.rpc('create_campaign', { p: { id, name: baseName, file_name: fileName, status: 'active', demo, timers, hard_close_at: due.toISOString(),
    creators: roster.creators.filter((c) => used.has(c.creator_id)), invitations, emails }, p_now: now.toISOString() });
  return { status: 201, body: { status: 'accepted', campaign_id: id, invitations: invitations.length, summary_due_by: due.toISOString(), url: `${env.appUrl()}/c/${id}`, demo } };
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s);
export const getCampaign = (db: Db, id: string) => db.rpc<CampaignView | null>('campaign_view', { p_id: id });
export const ipKey = (ip: string) => 'upload:' + createHash('sha256').update(ip).digest('hex').slice(0, 24);

export const publicInvitation = (i: Inv) => ({
  invite_id: i.invite_id, creator_id: i.creator_id, creator_name: i.creator_name, campaign: i.campaign_name, state: i.state,
  status: STATUS[i.state] ?? 'IN_PROGRESS', fee: i.state === 'confirmed' ? i.agreed_fee : null, next_action_at: i.next_action_at, last_event: i.last_event, summary_line: summaryLine(i),
});
export const summaryOf = (c: CampaignView) => summaryText(c.invitations);

export async function replyAsCreator(db: Db, c: CampaignView, invitationId: string, text: string, now: Date): Promise<boolean> {
  const inv = c.invitations.find((i) => i.id === invitationId);
  if (!inv || !c.demo) return false;
  const id = await db.rpc<string | null>('add_inbound', { p: { message_id: messageId().replace('<gl-', '<sim-'), campaign_id: c.id, invitation_id: inv.id,
    from_email: inv.creator_email, subject: `Re: [${inv.invite_id}] ${inv.campaign_name}`, body_raw: text, body_text: text, kind: 'reply', simulated: true,
    received_at: now.toISOString(), status: 'received', reason: isUnsubscribe(text) ? 'Asked not to be emailed' : null } });
  return Boolean(id);
}

// a leading = + - @ would run as a formula when the file is opened
const safe = (v: unknown) => (typeof v === 'string' && /^[=+\-@\t]/.test(v) && v !== '-' ? `'${v}` : v);
const COLS = ['invite_id', 'creator_id', 'creator_name', 'campaign', 'deliverables', 'post_deadline', 'standard_fee', 'max_fee', 'status', 'agreed_fee', 'note'];
const exportRows = (c: CampaignView) => c.invitations.map((i) => [i.invite_id, i.creator_id, i.creator_name, i.campaign_name, i.deliverables, i.post_deadline.slice(0, 10),
  i.standard_fee, i.max_fee, STATUS[i.state] ?? 'IN_PROGRESS', i.state === 'confirmed' ? i.agreed_fee : '-', i.note ?? ''].map(safe));

export const exportCsv = (c: CampaignView) =>
  '﻿' + [COLS, ...exportRows(c)].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n';
export async function exportXlsx(c: CampaignView): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Results');
  ws.columns = COLS.map((h) => ({ header: h, width: Math.max(14, h.length + 4) }));
  ws.getRow(1).font = { bold: true };
  for (const r of exportRows(c)) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
