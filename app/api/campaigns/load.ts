import { db } from '@/lib/db';
import { getCampaign, isUuid, type CampaignView } from '@/lib/campaigns';
import { fail, UNAVAILABLE } from '@/lib/server';

export type Ctx = { params: Promise<{ id: string }> };
export async function load(ctx: Ctx): Promise<CampaignView | Response> {
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(404, 'There is no campaign with this ID');
  try { return (await getCampaign(db, id)) ?? fail(404, 'There is no campaign with this ID'); } catch { return fail(503, UNAVAILABLE); }
}
