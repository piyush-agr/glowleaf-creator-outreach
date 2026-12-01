import { db } from '@/lib/db';
import { fail, json, options, UNAVAILABLE } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const OPTIONS = options;
const mask = (e: string) => e.replace(/^(.{1,2})[^@]*@/, '$1***@');
/** Lists never show a full address. */
export async function GET() {
  try {
    const m = await db.rpc<{ sent: Record<string, string>[]; inbox: Record<string, string>[] }>('mail_view', { p_limit: 300 });
    const hide = (s: string | null) => (s ?? '').replace(/[^\s<>(),;:"]+@[^\s<>(),;:"]+/g, mask);
    return json({
      sent: m.sent.map((x) => ({ ...x, to_email: mask(x.to_email), body_text: hide(x.body_text), error: x.error ? hide(x.error) : null })),
      inbox: m.inbox.map((x) => ({ ...x, from_email: mask(x.from_email), body_text: hide(x.body_text), subject: hide(x.subject) })),
    });
  } catch { return fail(503, UNAVAILABLE); }
}
