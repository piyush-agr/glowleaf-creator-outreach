import { summaryOf } from '@/lib/campaigns';
import { CORS, options } from '@/lib/server';
import { load, type Ctx } from '../../load';

export const OPTIONS = options;
export async function GET(_: Request, ctx: Ctx) {
  const c = await load(ctx);
  if (c instanceof Response) return c;
  return new Response(summaryOf(c), { headers: { ...CORS, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
