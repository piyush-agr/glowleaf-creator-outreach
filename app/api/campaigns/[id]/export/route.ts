import { exportCsv, exportXlsx } from '@/lib/campaigns';
import { CORS, fail, options } from '@/lib/server';
import { load, type Ctx } from '../../load';

export const OPTIONS = options;
export async function GET(req: Request, ctx: Ctx) {
  const format = new URL(req.url).searchParams.get('format') ?? 'xlsx';
  if (format !== 'xlsx' && format !== 'csv') return fail(400, 'format must be xlsx or csv');
  const c = await load(ctx);
  if (c instanceof Response) return c;
  const headers = { ...CORS, 'content-disposition': `attachment; filename="glowleaf-${c.id.slice(0, 8)}.${format}"`,
    'content-type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  return new Response(format === 'csv' ? exportCsv(c) : new Uint8Array(await exportXlsx(c)), { headers });
}
