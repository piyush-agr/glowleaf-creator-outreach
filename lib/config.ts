const num = (k: string, d: number) => {
  const v = Number(process.env[k]);
  return process.env[k] && Number.isFinite(v) ? v : d;
};
const flag = (k: string, d: boolean) => (process.env[k] ? /^(1|true|yes|on)$/i.test(process.env[k]!) : d);

export type Timers = { reminder: number; no_response: number; silence: number; hard_close: number };

/** Non-secret settings. Each can be overridden with an environment variable. */
export const config = {
  senderName: process.env.SENDER_NAME || 'Glowleaf Partnerships',
  timers: {
    reminder: num('REMINDER_MIN', 30),
    no_response: num('NO_RESPONSE_MIN', 30),
    silence: num('SILENCE_MIN', 30),
    hard_close: num('HARD_CLOSE_MIN', 110),
  } as Timers,
  demoTimers: {
    reminder: num('DEMO_REMINDER_MIN', 1),
    no_response: num('DEMO_NO_RESPONSE_MIN', 1),
    silence: num('DEMO_SILENCE_MIN', 1),
    hard_close: num('DEMO_HARD_CLOSE_MIN', 6),
  } as Timers,
  dailySendCap: num('DAILY_SEND_CAP', 450),
  uploadsPerHour: num('UPLOADS_PER_HOUR', 120),
  maxFileBytes: num('MAX_FILE_BYTES', 2 * 1024 * 1024),
  maxInvitations: num('MAX_INVITATIONS', 100),
  sendPerTick: num('SEND_PER_TICK', 20),
  repliesPerTick: num('REPLIES_PER_TICK', 12),
  inboxPerTick: num('INBOX_PER_TICK', 30),
  timersPerTick: num('TIMERS_PER_TICK', 200),
  tickBudgetMs: num('TICK_BUDGET_MS', 40_000),
  aiMaxFailedTicks: num('AI_MAX_FAILED_TICKS', 3),
  aiMinConfidence: num('AI_MIN_CONFIDENCE', 0.6),
  aiTimeoutMs: num('AI_TIMEOUT_MS', 12_000),
  sendReceipt: flag('SEND_RECEIPT', false),
};

export const env = {
  gmail: () => (process.env.GMAIL_ADDRESS || '').trim().toLowerCase(),
  gmailPassword: () => (process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, ''),
  geminiKey: () => (process.env.GEMINI_API_KEY || '').trim(),
  aiModel: () => (process.env.AI_MODEL || 'gemini-3.1-flash-lite').trim(),
  tickSecret: () => (process.env.TICK_SECRET || '').trim(),
  appUrl: () => (process.env.APP_BASE_URL || 'http://localhost:3000').trim().replace(/\/$/, ''),
  alert: () => (process.env.FALLBACK_ALERT_EMAIL || process.env.GMAIL_ADDRESS || '').trim().toLowerCase(),
};
