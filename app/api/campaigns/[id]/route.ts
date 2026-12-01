import { publicInvitation } from '@/lib/campaigns';
import { summaryLine } from '@/lib/rules';
import { json, options } from '@/lib/server';
import { load, type Ctx } from '../load';

export const OPTIONS = options;
export async function GET(req: Request, ctx: Ctx) {
  const c = await load(ctx);
  if (c instanceof Response) return c;
  if (new URL(req.url).searchParams.get('view') === 'full') return json(c);
  return json({ campaign_id: c.id, name: c.name, status: c.status, demo: c.demo, created_at: c.created_at, summary_due_by: c.hard_close_at, settled_at: c.settled_at,
    errors: c.errors ?? undefined, invitations: c.invitations.map(publicInvitation), summary_lines: c.invitations.map(summaryLine) });
}
