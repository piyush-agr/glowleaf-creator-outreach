import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/config';
import { deps, fail, json, options } from '@/lib/server';
import { tick } from '@/lib/tick';

export const maxDuration = 60;
export const OPTIONS = options;
const h = (s: string) => createHash('sha256').update(s).digest();

export async function POST(req: Request) {
  const want = env.tickSecret(), got = req.headers.get('x-tick-secret') ?? '';
  if (!want || !timingSafeEqual(h(want), h(got))) return fail(401, 'A valid x-tick-secret header is required');
  try { return json({ ok: true, ...(await tick(deps())) }); } catch (e) {
    console.error('tick failed:', (e as Error).message);
    return fail(503, 'This tick could not finish. The next one will pick up where it stopped.');
  }
}
