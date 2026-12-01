import { db } from './db';
import { gmailMailer } from './mail';
import { geminiReader } from './ai';
import { tick, type Deps, type TickReport } from './tick';

export const deps = (): Deps => ({ db, mailer: gmailMailer(), ai: geminiReader, now: () => new Date() });

/** Background nudge from uploads and open pages. At most one every `secs`; the minute tick does not depend on it. */
/** Actions (uploads, replies) use their own short lease, so an open page's 20 s lease never delays them. */
export async function nudge(secs: number, key: 'page' | 'action' = 'action'): Promise<TickReport | null> {
  try {
    const ok = await db.rpc<boolean>('take_lease', { p_key: `nudge:${key}`, p_now: new Date().toISOString(), p_secs: secs });
    return ok ? await tick(deps()) : null;
  } catch (e) {
    console.error('nudge failed:', (e as Error).message);
    return null;
  }
}

export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, x-tick-secret, x-file-name' };
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...CORS, 'cache-control': 'no-store' } });
export const options = () => new Response(null, { status: 204, headers: CORS });
export const fail = (status: number, message: string) => json({ status: 'error', message }, status);
export const UNAVAILABLE = 'The database is not reachable right now. Nothing was lost. Try again in a minute.';
