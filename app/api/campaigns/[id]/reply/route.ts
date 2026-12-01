import { after } from 'next/server';
import { db } from '@/lib/db';
import { isUuid, replyAsCreator } from '@/lib/campaigns';
import { fail, json, nudge, options, UNAVAILABLE } from '@/lib/server';
import { load, type Ctx } from '../../load';

export const maxDuration = 60;
export const OPTIONS = options;
/** Demo campaigns only: a simulated creator reply through the same pipeline. */
export async function POST(req: Request, ctx: Ctx) {
  const c = await load(ctx);
  if (c instanceof Response) return c;
  if (!c.demo) return fail(403, 'Simulated replies work only in demo campaigns');
  const b = (await req.json().catch(() => null)) as { invitation_id?: unknown; text?: unknown } | null;
  const text = typeof b?.text === 'string' ? b.text.trim().slice(0, 4000) : '';
  if (!text || typeof b?.invitation_id !== 'string' || !isUuid(b.invitation_id)) return fail(400, 'Send invitation_id and text');
  try {
    if (!(await replyAsCreator(db, c, b.invitation_id, text, new Date()))) return fail(404, 'That invitation is not in this campaign');
  } catch { return fail(503, UNAVAILABLE); }
  after(() => nudge(1));
  return json({ status: 'received', simulated: true }, 202);
}
