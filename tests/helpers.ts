import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { PGlite } from '@electric-sql/pglite';
import type { Db } from '../lib/db';
import { SendError, type InMail, type Mailer, type OutMail } from '../lib/mail';
import { AiUnavailable, type AiInput } from '../lib/ai';
import { getCampaign, upload } from '../lib/campaigns';
import { tick, type Deps } from '../lib/tick';
import type { Inv, Reading } from '../lib/types';

export const T0 = new Date('2026-12-01T06:00:00Z');
export const CH = ['creator_id', 'name', 'email', 'niche', 'standard_fee', 'max_fee'];
export const IH = ['invite_id', 'creator_id', 'campaign', 'deliverables', 'post_deadline', 'manager_email'];
export const creator = (n: number, o: Record<string, unknown> = {}) =>
  ({ creator_id: `C00${n}`, name: `Creator${n} Test`, email: `c${n}@example.com`, niche: 'Skincare', standard_fee: 10000, max_fee: 14000, ...o });
export const invite = (n: number, o: Record<string, unknown> = {}) =>
  ({ invite_id: `INV-00${n}`, creator_id: `C00${n}`, campaign: 'Glow Serum Launch', deliverables: '1 Reel and 2 Stories', post_deadline: '2026-12-15', manager_email: 'manager@example.com', ...o });

export async function book(cs: Record<string, unknown>[], is: Record<string, unknown>[], o: { ch?: string[]; ih?: string[]; cn?: string | null; in?: string | null } = {}) {
  const wb = new ExcelJS.Workbook();
  const add = (name: string | null, head: string[], rows: Record<string, unknown>[]) => {
    if (!name) return;
    const ws = wb.addWorksheet(name);
    ws.addRow(head);
    rows.forEach((r) => ws.addRow(head.map((h) => r[h.trim().toLowerCase()] as string)));
  };
  add(o.cn === undefined ? 'Creators' : o.cn, o.ch ?? CH, cs);
  add(o.in === undefined ? 'Invitations' : o.in, o.ih ?? IH, is);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const reading = (o: Partial<Reading> & { evidence_quote: string }): Reading =>
  ({ intent: 'unclear', fee_named_inr: null, accepts_fee: false, extra_requests: [], question: null, confidence: 0.95, ...o });

export async function world() {
  const pg = new PGlite();
  await pg.exec(readFileSync('supabase/migrations/20261201000001_core.sql', 'utf8'));
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown> = {}) {
      const k = Object.keys(args);
      const vals = k.map((x) => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]));
      const { rows } = await pg.query<{ r: T }>(`select ${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(',')}) as r`, vals);
      return rows[0]?.r as T;
    },
  };
  let now = T0, n = 0;
  const sent: OutMail[] = [];
  let inbox: InMail[] = [];
  const aiSaw: AiInput[] = [];
  const answers = new Map<string, Reading>();
  const w = {
    pg, db, sent, aiSaw, answers,
    smtp: 'ok' as 'ok' | 'down' | 'rejected' | 'unknown', imapDown: false, aiDown: false, inSentFolder: new Set<string>(),
    get now() { return now; }, set now(v: Date) { now = v; },
    later(min: number) { now = new Date(now.getTime() + min * 60_000); },
    deps: null as unknown as Deps,
    tick: () => tick(w.deps),
    async up(cs: Record<string, unknown>[], is: Record<string, unknown>[], demo = false) {
      const r = await upload(db, await book(cs, is), 'roster.xlsx', demo, now);
      return { ...r, id: r.body.campaign_id as string };
    },
    view: async (id: string) => (await getCampaign(db, id))!,
    inv: async (id: string, inviteId = 'INV-001') => (await getCampaign(db, id))!.invitations.find((i: Inv) => i.invite_id === inviteId)!,
    to: (addr: string) => sent.filter((m) => m.to === addr),
    /** Queue a reply to the last email that address got, and what the AI will say about it. */
    reply(from: string, text: string, r: Partial<Reading> | null = null, o: Partial<InMail> = {}) {
      const last = sent.filter((m) => m.to === from).at(-1);
      if (r) answers.set(text, reading({ evidence_quote: text, ...r }));
      now = new Date(now.getTime() + 1000);
      inbox.push({ message_id: `<in-${++n}@x>`, from, subject: `Re: ${last?.subject ?? ''}`, text, raw: text, in_reply_to: last?.message_id ?? null, refs: last ? [last.message_id] : [], received_at: now, ...o,
        headers: { 'authentication-results': `mx.google.com; spf=pass smtp.mailfrom=${from}; dmarc=pass (p=NONE) header.from=${from.split('@')[1]}`, ...o.headers } });
    },
  };
  const mailer: Mailer = {
    configured: () => true,
    async send(m) {
      if (w.smtp === 'down') throw new SendError('connection refused', 'never');
      if (w.smtp === 'rejected') throw new SendError('550 no such user', 'rejected');
      sent.push(m); w.inSentFolder.add(m.message_id);
      if (w.smtp === 'unknown') throw new SendError('timed out', 'unknown');
    },
    wasSent: async (id) => w.inSentFolder.has(id),
    async fetchNew(want) {
      if (w.imapDown) throw new Error('imap down');
      const ok = await want(inbox.map((m) => m.message_id));
      return inbox.filter((m) => ok.has(m.message_id));
    },
    close: async () => {},
  };
  w.deps = { db, mailer, now: () => now, ai: async (i) => {
    aiSaw.push(i);
    if (w.aiDown) throw new AiUnavailable('down');
    return answers.get(i.reply) ?? reading({ evidence_quote: i.reply.slice(0, 60) });
  } };
  return w;
}
export type World = Awaited<ReturnType<typeof world>>;
