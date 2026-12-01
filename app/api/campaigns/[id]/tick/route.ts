import { after } from 'next/server';
import { json, nudge } from '@/lib/server';

export const maxDuration = 60;
/** An open campaign page keeps things moving. Leased, so many open pages cost one tick. */
export async function POST() {
  after(() => nudge(20));
  return json({ ok: true }, 202);
}
