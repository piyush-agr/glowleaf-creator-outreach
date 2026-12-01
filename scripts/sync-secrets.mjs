// Copies values from .env.local to Vercel, GitHub Actions and Supabase Vault without printing them.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => /^[A-Z_]+=./.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]));
const APP = process.argv[2];
if (!APP) throw new Error('usage: node scripts/sync-secrets.mjs https://app-url');
env.APP_BASE_URL = APP;
if (!env.FALLBACK_ALERT_EMAIL && env.GMAIL_ADDRESS) env.FALLBACK_ALERT_EMAIL = env.GMAIL_ADDRESS;
for (const k of ['GMAIL_ADDRESS', 'GMAIL_APP_PASSWORD', 'GEMINI_API_KEY', 'AI_MODEL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'TICK_SECRET', 'APP_BASE_URL', 'FALLBACK_ALERT_EMAIL']) {
  if (!env[k]) { console.log(k, 'empty, skipped'); continue; }
  try { execFileSync('vercel', ['env', 'add', k, 'production', '--force'], { input: env[k], stdio: ['pipe', 'ignore', 'ignore'] }); console.log(k, 'set in Vercel'); }
  catch { console.log(k, 'FAILED'); process.exitCode = 1; }
}
for (const k of ['APP_BASE_URL', 'TICK_SECRET']) { execFileSync('gh', ['secret', 'set', k], { input: env[k], stdio: ['pipe', 'ignore', 'inherit'] }); console.log(k, 'set in GitHub'); }
if (env.SUPABASE_SERVICE_ROLE_KEY) {
  const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/set_tick_target`, { method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, ...(env.SUPABASE_SERVICE_ROLE_KEY.startsWith('ey') ? { authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } : {}), 'content-type': 'application/json' }, body: JSON.stringify({ p_url: `${APP}/api/tick`, p_secret: env.TICK_SECRET }) });
  console.log('Vault', r.ok ? 'set' : `FAILED ${r.status}`);
} else console.log('Vault skipped: no Supabase key');
