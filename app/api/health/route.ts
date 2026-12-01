import { config, env } from '@/lib/config';
import { db } from '@/lib/db';
import { json, options } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const OPTIONS = options;
export async function GET() {
  let ok = false, stats: { sent_24h: number; queued: number } | null = null, last: { at?: string; inbox_ok?: boolean } | null = null;
  try {
    stats = await db.rpc('send_stats', { p_now: new Date().toISOString() });
    last = await db.rpc('get_state', { p_key: 'last_tick' });
    ok = true;
  } catch { /* reported as db: false */ }
  return json({ ok, db: ok, gmail_configured: Boolean(env.gmail() && env.gmailPassword()), ai_configured: Boolean(env.geminiKey()),
    last_tick_at: last?.at ?? null, inbox_ok: last?.inbox_ok ?? null, sent_24h: stats?.sent_24h ?? null, queued: stats?.queued ?? null, daily_cap: config.dailySendCap });
}
