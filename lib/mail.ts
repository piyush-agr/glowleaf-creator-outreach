import nodemailer, { type Transporter } from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { config, env } from './config';

export type OutMail = { to: string; subject: string; body_text: string; body_html: string; message_id: string; in_reply_to: string | null; refs: string | null };
export type InMail = {
  message_id: string; from: string; subject: string; text: string; raw: string; in_reply_to: string | null; refs: string[];
  headers: Record<string, string>; received_at: Date; junk?: boolean;
};
/** never: definitely not accepted, safe to retry. rejected: refused for good. unknown: may have gone, so check Sent before retrying. */
export class SendError extends Error {
  constructor(message: string, public outcome: 'never' | 'rejected' | 'unknown') { super(message); }
}
export interface Mailer {
  configured(): boolean;
  send(m: OutMail): Promise<void>;
  wasSent(messageId: string): Promise<boolean>;
  /** Calls back with ids first so messages already stored are never downloaded again. */
  fetchNew(isWanted: (ids: string[]) => Promise<Set<string>>, limit: number): Promise<InMail[]>;
  close(): Promise<void>;
}

export function gmailMailer(): Mailer {
  let smtp: Transporter | null = null;
  let imap: ImapFlow | null = null;
  const auth = () => ({ user: env.gmail(), pass: env.gmailPassword() });
  const inbox = async () => {
    if (imap?.usable) return imap;
    imap = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: auth(), logger: false, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 20000 } as never);
    imap.on('error', () => {});
    await imap.connect();
    return imap;
  };
  const special = async (c: ImapFlow, use: string) => (await c.list()).find((m) => m.specialUse === use)?.path;
  return {
    configured: () => Boolean(env.gmail() && env.gmailPassword()),
    async send(m) {
      smtp ??= nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: auth(), pool: true, maxConnections: 2,
        connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000 } as never);
      try {
        await smtp.sendMail({ from: { name: config.senderName, address: env.gmail() }, to: m.to, subject: m.subject, text: m.body_text, html: m.body_html,
          messageId: m.message_id, inReplyTo: m.in_reply_to ?? undefined, references: m.refs ?? undefined });
      } catch (e) {
        const err = e as { message: string; code?: string; command?: string; responseCode?: number };
        const rc = err.responseCode ?? 0;
        // a bad login or Gmail's own sending limit (5.4.5) is our problem, not a bad address
        if (err.code === 'EAUTH' || /5\.4\.5|daily user sending/i.test(err.message)) throw new SendError(err.message, 'never');
        if (rc >= 500) throw new SendError(err.message, 'rejected');
        if (rc >= 400 || err.code === 'EDNS' || (err.command === 'CONN' && err.code !== undefined)) throw new SendError(err.message, 'never');
        throw new SendError(err.message, 'unknown');
      }
    },
    async wasSent(id) {
      const c = await inbox();
      const path = (await special(c, '\\Sent')) ?? '[Gmail]/Sent Mail';
      const lock = await c.getMailboxLock(path);
      try { const r = await c.search({ header: { 'message-id': id } }, { uid: true }); return Array.isArray(r) && r.length > 0; } finally { lock.release(); }
    },
    async fetchNew(isWanted, limit) {
      const c = await inbox();
      const out: InMail[] = [];
      for (const path of ['INBOX', await special(c, '\\Junk')]) {
        if (!path || out.length >= limit) continue;
        const lock = await c.getMailboxLock(path);
        try {
          const uids = await c.search({ since: new Date(Date.now() - 2 * 86400_000) }, { uid: true });
          if (!uids || !uids.length) continue;
          const ids = new Map<number, string>();
          for await (const m of c.fetch(uids.slice(-400), { uid: true, envelope: true }, { uid: true })) if (m.envelope?.messageId) ids.set(m.uid, m.envelope.messageId);
          const wanted = await isWanted([...ids.values()]);
          for (const uid of [...ids].filter(([, id]) => wanted.has(id)).map(([u]) => u).slice(0, limit - out.length)) {
            const msg = await c.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true });
            if (!msg || !msg.source) continue;
            const p = await simpleParser(msg.source);
            const headers: Record<string, string> = {};
            // first wins: Gmail adds its own verdict on top, so a forged one below cannot replace it
            for (const l of p.headerLines) headers[l.key] ??= l.line.slice(l.line.indexOf(':') + 1).replace(/\s+/g, ' ').trim();
            const body = p.text ?? '';
            out.push({ message_id: p.messageId ?? ids.get(uid)!, from: (p.from?.value[0]?.address ?? '').toLowerCase(), subject: p.subject ?? '', text: body,
              raw: msg.source.toString('utf8').slice(0, 60_000), junk: path !== 'INBOX', in_reply_to: p.inReplyTo ?? null, refs: p.references ? [p.references].flat() : [], headers,
              received_at: new Date(msg.internalDate ?? p.date ?? Date.now()) });
          }
        } finally { lock.release(); }
      }
      return out;
    },
    async close() {
      smtp?.close(); smtp = null;
      if (imap) { try { await imap.logout(); } catch { /* already closed */ } imap = null; }
    },
  };
}
