import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** All data access goes through named SQL functions, so tests can run the same SQL in-process. */
export interface Db { rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> }

let client: SupabaseClient | null = null;
export const db: Db = {
  async rpc<T>(fn: string, args: Record<string, unknown> = {}) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('The database is not configured');
    client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (i, o) => fetch(i, { ...o, cache: 'no-store', signal: AbortSignal.timeout(8000) }) } });
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data as T;
  },
};
