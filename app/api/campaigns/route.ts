import { after } from 'next/server';
import { config } from '@/lib/config';
import { db } from '@/lib/db';
import { ipKey, upload } from '@/lib/campaigns';
import { fail, json, nudge, options, UNAVAILABLE } from '@/lib/server';

export const maxDuration = 60;
export const OPTIONS = options;

const yes = (v: unknown) => /^(1|true|yes|on)$/i.test(String(v ?? ''));

export async function POST(req: Request) {
  const ip = (req.headers.get('x-vercel-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'local').split(',')[0].trim();
  try {
    const ok = await db.rpc<boolean>('hit_rate_limit', { p_key: ipKey(ip), p_limit: config.uploadsPerHour, p_window_secs: 3600, p_now: new Date().toISOString() });
    if (!ok) return fail(429, `The limit is ${config.uploadsPerHour} uploads an hour. Try again later.`);
  } catch { return fail(503, UNAVAILABLE); }

  if (Number(req.headers.get('content-length') ?? 0) > config.maxFileBytes + 20_000) return fail(413, 'The file is over the 2 MB limit');
  const url = new URL(req.url);
  let demo = yes(url.searchParams.get('demo')), name = req.headers.get('x-file-name') ?? url.searchParams.get('file_name') ?? 'roster.xlsx', buf: Buffer;
  try {
    if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      if (!(file instanceof File)) return fail(400, 'Send the roster in a multipart field named "file"');
      name = file.name || name;
      demo ||= yes(form.get('demo'));
      buf = Buffer.from(await file.arrayBuffer());
    } else buf = Buffer.from(await req.arrayBuffer());
  } catch { return fail(400, 'The upload could not be read. Send multipart/form-data with a "file" field, or the raw .xlsx bytes.'); }
  if (buf.length > config.maxFileBytes) return fail(413, 'The file is over the 2 MB limit');
  name = name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/^.*[\\/]/, '').slice(0, 120);

  try {
    const r = await upload(db, buf, name, demo, new Date());
    after(() => nudge(1));
    return json(r.body, r.status);
  } catch (e) {
    console.error('upload failed:', (e as Error).message);
    return fail(503, UNAVAILABLE);
  }
}

export async function GET() {
  try { return json({ campaigns: await db.rpc('list_campaigns', { p_limit: 100 }) }); } catch { return fail(503, UNAVAILABLE); }
}
