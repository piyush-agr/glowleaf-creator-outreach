import { config } from './config';
import type { Extra, Reading } from './types';

/** Keep only what the creator typed: drop quoted history and signature blocks. */
export function stripReply(raw: string): string {
  const lines = raw.replace(/\r\n?/g, '\n').replace(/ /g, ' ').split('\n');
  const isHeader = (i: number) => {
    const l = lines[i].trim();
    if (/^-{2,}\s*(original message|forwarded message)\s*-{2,}$/i.test(l) || /^_{10,}$/.test(l)) return true;
    const two = `${l} ${(lines[i + 1] ?? '').trim()} ${(lines[i + 2] ?? '').trim()}`;
    if (/^on\b.{4,200}?\bwrote:/i.test(two) && /\d/.test(two)) return true;
    return /^from:\s.+/i.test(l) && /^(sent|date|to):\s/i.test((lines[i + 1] ?? '').trim());
  };
  const cut = lines.findIndex((_, i) => isHeader(i));
  const clean = (ls: string[]) => {
    const body = ls.filter((l) => !/^\s*>/.test(l));
    const sig = body.findIndex((l) => /^--\s?$/.test(l) || /^sent from (my|outlook|yahoo|gmail)/i.test(l.trim()) || /^get outlook for/i.test(l.trim()));
    return (sig >= 0 ? body.slice(0, sig) : body).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  };
  const top = clean(cut >= 0 ? lines.slice(0, cut) : lines);
  if (top || cut < 0) return top;
  // bottom-posted reply: skip the "On … wrote:" lines, then drop the quoted ones
  let rest = cut;
  while (rest < lines.length && !/wrote:\s*$/i.test(lines[rest])) rest++;
  return rest < lines.length ? clean(lines.slice(rest + 1)) : '';
}

export function isAutoReply(h: Record<string, string>, subject: string, body: string): boolean {
  if (h['auto-submitted'] && !/^no\b/i.test(h['auto-submitted'])) return true;
  if (h['x-autoreply'] || h['x-autorespond'] || /^(bulk|auto_reply|junk)$/i.test(h['precedence'] ?? '')) return true;
  if (/^\s*(automatic reply|auto(matic)?[- ]?reply|out of (the )?office|autoreply)\b/i.test(subject)) return true;
  return body.length < 1200 && /\b(i am|i'm|i’m)\s+(currently\s+)?(out of (the )?office|on (annual |maternity |paternity )?leave)\b|\bthis is an auto(mated|matic)[- ](reply|response)\b/i.test(body);
}

export function bounceKind(from: string, h: Record<string, string>, subject: string, raw: string): 'bounce' | 'delay' | null {
  const ct = h['content-type'] ?? '';
  const isDsn = /^(mailer-daemon|postmaster)@/i.test(from) || /report-type="?delivery-status/i.test(ct);
  if (!isDsn) return null;
  if (/\bdelay/i.test(subject) || /^action:\s*delayed/im.test(raw)) return 'delay';
  return 'bounce';
}

/**
 * Did Gmail itself confirm that this mail came from the From domain? Anything else is untrusted for address-only matching.
 * Comments and quoted strings go first because the sender controls their contents.
 */
export function senderVerified(h: Record<string, string>, from: string): boolean {
  let a = (h['authentication-results'] ?? '').toLowerCase().replace(/"(?:\\.|[^"\\])*"/g, 'quoted');
  for (let prev = ''; prev !== a;) { prev = a; a = a.replace(/\((?:\\.|[^()\\])*\)/g, ' '); }
  if (/["()]/.test(a)) return false;
  const [server, ...parts] = a.split(';').map((p) => p.trim());
  const domain = from.toLowerCase().split('@')[1] ?? '';
  if (server !== 'mx.google.com' || !domain) return false;
  // the domain itself or its parent/child, as in DMARC relaxed alignment
  const aligned = (d: string) => d === domain || (d.includes('.') && domain.endsWith(`.${d}`)) || d.endsWith(`.${domain}`);
  const methods = parts.map((p) => p.split(/\s+/)).map(([m, ...props]) => ({ m, props }));
  const prop = (x: { props: string[] }, k: string) => x.props.filter((p) => p.startsWith(`${k}=`)).map((p) => p.slice(k.length + 1));
  const only = (v: string[]) => (v.length === 1 ? v[0].split('@').pop()! : '');
  if (methods.some((x) => x.m === 'dmarc=fail')) return false;
  return methods.some((x) =>
    (x.m === 'dmarc=pass' && only(prop(x, 'header.from')) === domain) ||
    (x.m === 'spf=pass' && aligned(only(prop(x, 'smtp.mailfrom')))) ||
    (x.m === 'dkim=pass' && aligned(only([...prop(x, 'header.i'), ...prop(x, 'header.d')].slice(0, 1)))));
}

const UNSUB = [
  /\bunsubscribe\b/i, /\bopt(ing)?[ -]?(me )?out\b/i,
  /\b(stop|quit|cease)\s+(e-?mailing|mailing|contacting|messaging|writing to|sending (me )?(any )?(more )?(e-?mails?|mails?|messages))\b/i,
  /\b(do not|don'?t|dont|never)\s+(ever\s+)?(e-?mail|mail|contact|message|write to)\s+(me|us)\b(?!\s+(before|until|till|on|after|between|at)\b)/i,
  /\b(remove|take|delete)\s+(me|my (e-?mail|address|name|id))\b.{0,30}\b(list|database|records|mailing)\b/i,
  /\bno more (e-?mails?|mails?|messages)\b/i,
  /\b(do not|don'?t|dont)\s+(want|wish)\s+(to\s+(receive|get)\s+)?(any\s+)?(more\s+|further\s+)?(of\s+)?(these\s+|your\s+)?(e-?mails|mails)\b/i,
  /\b(e-?mail|mail|contact)\s+(mat|na)\s+(karo|kar|karna|bhejo|bhejna)\b/i,
];
export const isUnsubscribe = (text: string) => {
  const t = text.replace(/[’‘]/g, "'");
  return UNSUB.some((r) => r.test(t));
};

const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, dus: 10, gyarah: 11, gyaarah: 11, barah: 12, baarah: 12,
  terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20, pachees: 25, pachis: 25, tees: 30, chalis: 40, pachas: 50,
};
const wordAlt = Object.keys(WORDS).join('|');

/** Every rupee-like amount written in the text, in order. Audience sizes are not amounts. */
export function moneyIn(text: string): number[] {
  const t = text.toLowerCase();
  const found: { at: number; n: number }[] = [];
  const audience = /^\s*\+?\s*(plus\s+)?(followers?|subs\b|subscribers?|views?|reach|likes|impressions|audience|fans|people)/;
  for (const m of t.matchAll(/(₹|\brs\.?|\binr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b|l\b|lakhs?\b|lacs?\b|thousand\b|hundred\b|hazaa?r\b|hajaa?r\b|crores?\b)?/g)) {
    const end = m.index + m[0].length;
    if (audience.test(t.slice(end, end + 30))) continue;
    const unit = m[3] ?? '';
    const mult = !unit ? 1 : unit === 'hundred' ? 100 : /^(k|th|haz|haj)/.test(unit) ? 1000 : /^l/.test(unit) ? 100_000 : 10_000_000;
    const n = Math.round(Number(m[2].replace(/,/g, '')) * mult);
    if (Number.isFinite(n) && n > 0) found.push({ at: m.index, n });
  }
  for (const m of t.matchAll(new RegExp(`\\b(?:(${wordAlt})[ -])?(${wordAlt}) (thousand|hundred|hazaa?r|hajaa?r|lakhs?|lacs?)(?:\\s+(?:and\\s+)?(${wordAlt})\\s+hundred)?\\b`, 'g'))) {
    const end = m.index + m[0].length;
    if (audience.test(t.slice(end, end + 30))) continue;
    const base = (m[1] && WORDS[m[1]] >= 20 && WORDS[m[2]] < 10 ? WORDS[m[1]] : 0) + WORDS[m[2]];
    const mult = /^(th|haz|haj)/.test(m[3]) ? 1000 : m[3] === 'hundred' ? 100 : 100_000;
    found.push({ at: m.index, n: base * mult + (m[4] ? WORDS[m[4]] * 100 : 0) });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.n);
}

const squash = (s: string) => s.toLowerCase().replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[\s​]+/g, ' ').replace(/^["'.\s]+|["'.\s]+$/g, '');
export const quoteAppears = (quote: string, reply: string) => squash(quote).length > 0 && squash(reply).includes(squash(quote));

const NET: [Extra['type'], RegExp][] = [
  ['exclusivity', /\bexclusiv\w*|\bnon[- ]?compete\b/i],
  ['usage_rights', /\b(usage|content|ad|ads|advertising|whitelisting) rights\b|\bwhitelist\w*|\b(re-?use|boost|run)\b.{0,40}\b(ads?|adverts?|paid)\b|\bperpetuity\b/i],
  ['payment_terms', /\b(advance|upfront|up front)\b.{0,20}\b(payment|pay|fee|amount)\b|\b(pay|payment|paid|money|amount)\b.{0,25}\b(in advance|upfront|up front|advance)\b|\b\d{1,3}\s?% (advance|upfront)\b|\bgst\b/i],
];
const netExtras = (reply: string): Extra[] =>
  NET.flatMap(([type, re]) => {
    const m = re.exec(reply);
    if (!m) return [];
    const start = Math.max(reply.lastIndexOf('.', m.index), reply.lastIndexOf('\n', m.index)) + 1;
    return [{ type, quote: reply.slice(start, start + 160).split(/[.\n]/)[0].trim() || m[0] }];
  });

/** Check the AI's reading against the actual words before any rule sees it. */
export function verifyReading(reply: string, r: Reading): { reading: Reading; checks: string[] } {
  const checks: string[] = [];
  const unclear = (why: string): { reading: Reading; checks: string[] } => {
    checks.push(why);
    return { reading: { ...r, intent: 'unclear', fee_named_inr: null, accepts_fee: false, extra_requests: netExtras(reply), question: null }, checks };
  };
  if (isUnsubscribe(reply)) return { reading: { ...r, intent: 'unsubscribe', extra_requests: [], fee_named_inr: null }, checks: ['Unsubscribe wording found by code'] };
  if (!quoteAppears(r.evidence_quote, reply)) return unclear('The evidence quote is not in the reply, so it was treated as unclear');
  checks.push('Evidence quote found in the reply');
  if (r.intent === 'unsubscribe') return { reading: { ...r, extra_requests: [], fee_named_inr: null }, checks };
  if (r.confidence < config.aiMinConfidence) return unclear(`Confidence ${r.confidence} is below ${config.aiMinConfidence}, so it was treated as unclear`);

  const claimed = r.extra_requests.filter((e) => quoteAppears(e.quote, reply));
  if (claimed.length < r.extra_requests.length && !claimed.length && !netExtras(reply).length)
    return unclear('An extra request could not be found in the reply, so it was treated as unclear');
  const extras = [...claimed];
  for (const e of netExtras(reply)) if (!extras.some((x) => x.type === e.type)) { extras.push(e); checks.push(`Code also spotted ${e.type.replace('_', ' ')}`); }

  const amounts = moneyIn(reply);
  let fee = r.fee_named_inr === null ? null : Math.round(r.fee_named_inr);
  if (fee !== null) {
    if (amounts.includes(fee)) checks.push('Fee found in the reply');
    else { checks.push('The fee is not in the reply, so it was discarded'); fee = null; }
  }
  const reading: Reading = { ...r, fee_named_inr: fee, extra_requests: extras };
  // "yes" next to an amount the reading did not account for is not a clear yes to a specific fee
  if (r.intent === 'accept' && fee === null && !extras.length) {
    const stray = amounts.filter((n) => n >= 500 && !(n >= 2024 && n <= 2035 && new RegExp(`\\b${n}\\b`).test(reply)));
    if (stray.length) return unclear('The reply names an amount that was not accounted for, so it was treated as unclear');
  }
  if (r.intent === 'accept' && fee === null && !r.accepts_fee && !extras.length) return unclear('No clear yes to a fee');
  return { reading, checks };
}

/** Used only when the AI is down. Cautious: anything it is not sure about is unclear. */
export function regexReading(reply: string, offered: number): Reading {
  const t = squash(reply);
  const base: Reading = { intent: 'unclear', fee_named_inr: null, accepts_fee: false, extra_requests: netExtras(reply), question: null, evidence_quote: reply.trim().split(/\s+/).slice(0, 25).join(' '), confidence: 0.7 };
  if (isUnsubscribe(reply)) return { ...base, intent: 'unsubscribe', extra_requests: [] };
  if (base.extra_requests.length) return { ...base, intent: 'out_of_scope' };
  const maybe = /\b(maybe|perhaps|might|not sure|let me|think about|get back|depends|unless|except|instead|only if|provided|assuming|but)\b/.test(t);
  const no = /\b(no|nope|not interested|can't|cannot|won't|unable|decline|pass on|nahi|nahin|sorry)\b/.test(t);
  const yes = /\b(yes|yep|yeah|sure|accept|accepted|agree|agreed|deal|confirmed|i'm in|sounds good|works for me|happy to|let's do|done|chalega|theek hai|thik hai|haan|okay|ok)\b/.test(t);
  const amounts = [...new Set(moneyIn(reply).filter((n) => n >= 500 && !(n >= 2024 && n <= 2035)))];
  if (amounts.length > 1 || t.includes('?') || maybe) return base;
  if (amounts.length === 1 && !no)
    return { ...base, intent: amounts[0] === offered && yes ? 'accept' : 'counter', fee_named_inr: amounts[0], accepts_fee: yes };
  if (amounts.length === 0 && yes && !no) return { ...base, intent: 'accept', accepts_fee: true };
  if (amounts.length === 0 && no && !yes && /\b(not interested|no thanks|no thank you|can't|cannot|won't|unable|decline|pass on|nahi|nahin|^no\b|no)\b/.test(t))
    return { ...base, intent: 'decline' };
  return base;
}
