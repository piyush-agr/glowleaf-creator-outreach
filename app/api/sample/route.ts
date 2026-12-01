import { isEmail } from '@/lib/roster';
import { sampleWorkbook } from '@/lib/sample';
import { CORS, fail, options } from '@/lib/server';

export const OPTIONS = options;
export async function GET(req: Request) {
  const inbox = (new URL(req.url).searchParams.get('inbox') ?? '').trim().toLowerCase();
  if (!isEmail(inbox)) return fail(400, 'Add ?inbox= with a valid email address');
  return new Response(new Uint8Array(await sampleWorkbook(inbox, new Date())), { headers: { ...CORS, 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': 'attachment; filename="glowleaf-sample-roster.xlsx"' } });
}
