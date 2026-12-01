import ExcelJS from 'exceljs';
import { config } from './config';

export type RosterError = { sheet: string; row: number | null; column: string | null; problem: string; fix: string };
export type Creator = { creator_id: string; name: string; email: string; niche: string; standard_fee: number; max_fee: number };
export type Invitation = {
  invite_id: string; creator_id: string; campaign: string; deliverables: string; post_deadline: string; manager_email: string;
};
export type RosterResult = {
  errors: RosterError[]; creators: Creator[]; invitations: Invitation[]; managerEmails: string[]; campaignName: string | null;
};

const CREATOR_COLS = ['creator_id', 'name', 'email', 'niche', 'standard_fee', 'max_fee'];
const INVITE_COLS = ['invite_id', 'creator_id', 'campaign', 'deliverables', 'post_deadline', 'manager_email'];

export const isEmail = (s: string) =>
  s.length <= 254 && !s.includes('..') &&
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(s);

export function parseFee(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && Number.isInteger(v) ? v : null;
  let s = String(v ?? '').trim().replace(/\s+/g, '');
  s = s.replace(/^(₹|rs\.?|inr)/i, '').replace(/(\/-|inr)$/i, '');
  if (!/^[+-]?(\d+|\d{1,3}(,\d{2,3})+)(\.0+)?$/.test(s)) return null;
  return Number(s.replace(/,/g, ''));
}

const iso = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && y < 2200 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
    ? t.toISOString().slice(0, 10) : null;
};

export function parseDate(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    return n > 20000 && n < 110000 ? new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10) : null;
  }
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]00:00(?::00(?:\.0+)?)?Z?)?$/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  return m ? iso(+m[3], +m[2], +m[1]) : null;
}

export const todayIST = (now: Date) => new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

function cellValue(v: unknown): unknown {
  if (v === null || v === undefined || v instanceof Date || typeof v === 'number' || typeof v === 'string') return v ?? '';
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('error' in o) return '';
    if ('result' in o) return cellValue(o.result);
    if ('richText' in o) return (o.richText as { text: string }[]).map((t) => t.text).join('');
    if ('text' in o) return cellValue(o.text);
    return '';
  }
  return String(v);
}
const text = (v: unknown) =>
  // control characters could otherwise break an email header
  (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '')).replace(/[\u0000-\u001f\u007f​﻿ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const norm = (v: unknown) => text(v).toLowerCase();

type Row = { n: number; get: (c: string) => unknown };

function readSheet(wb: ExcelJS.Workbook, name: string, cols: string[], errors: RosterError[]): Row[] {
  const ws = wb.worksheets.find((w) => norm(w.name) === name.toLowerCase());
  if (!ws) {
    errors.push({ sheet: name, row: null, column: null, problem: `The sheet "${name}" is missing`, fix: `Add a sheet named ${name}, as in the template` });
    return [];
  }
  const head = new Map<string, number>();
  let headRow = 0;
  for (let r = 1; r <= Math.min(ws.rowCount, 10) && !headRow; r++) {
    ws.getRow(r).eachCell((c, i) => { const h = norm(cellValue(c.value)); if (h && !head.has(h)) head.set(h, i); });
    if (head.size) headRow = r;
  }
  const missing = cols.filter((c) => !head.has(c));
  for (const c of missing) errors.push({ sheet: name, row: headRow || null, column: c, problem: `The column "${c}" is missing`, fix: `Add a column headed ${c}` });
  const rows: Row[] = [];
  for (let r = headRow + 1; headRow && r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const get = (c: string) => (head.has(c) ? cellValue(row.getCell(head.get(c)!).value) : '');
    if (cols.every((c) => text(get(c)) === '')) continue;
    rows.push({ n: r, get });
  }
  if (!rows.length && !missing.length) errors.push({ sheet: name, row: null, column: null, problem: `The ${name} sheet has no data rows`, fix: 'Add at least one row under the headers' });
  // rows that cannot be checked column by column still yield manager emails
  return rows.map((x) => ({ ...x, get: (c: string) => (missing.includes(c) ? MISSING : x.get(c)) }));
}
const MISSING = Symbol('missing column');

const fileError = (problem: string, fix: string): RosterResult => ({
  errors: [{ sheet: 'File', row: null, column: null, problem, fix }], creators: [], invitations: [], managerEmails: [], campaignName: null,
});

export async function readRoster(buf: Buffer, now: Date): Promise<RosterResult> {
  const fix = 'Save it as a normal .xlsx file and upload it again';
  if (!buf.length) return fileError('The file is empty', fix);
  if (buf.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1')
    return fileError('The file is password-protected or in the old .xls format', 'Remove the password, save as .xlsx and upload it again');
  if (buf.subarray(0, 2).toString() !== 'PK') return fileError('This is not an Excel file', fix);
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    return fileError('The file is corrupt and cannot be opened', fix);
  }
  if (!wb.worksheets.length) return fileError('This is not an Excel workbook, or it has no sheets', fix);

  const errors: RosterError[] = [];
  const cRows = readSheet(wb, 'Creators', CREATOR_COLS, errors);
  const iRows = readSheet(wb, 'Invitations', INVITE_COLS, errors);
  const bad = (sheet: string, row: number, column: string, problem: string, f: string) => errors.push({ sheet, row, column, problem, fix: f });

  const creators: Creator[] = [];
  const ids = new Map<string, number>();
  for (const { n, get } of cRows) {
    const S = 'Creators';
    const has = (c: string) => get(c) !== MISSING;
    const str = (c: string) => (has(c) ? text(get(c)) : '');
    const id = str('creator_id');
    if (has('creator_id')) {
      if (!id) bad(S, n, 'creator_id', 'The creator ID is missing', 'Give each creator an ID such as C001');
      else if (ids.has(id.toLowerCase())) bad(S, n, 'creator_id', `"${id}" is already used on row ${ids.get(id.toLowerCase())}`, 'Use a different ID for each creator');
      else ids.set(id.toLowerCase(), n);
    }
    if (has('name') && !str('name')) bad(S, n, 'name', 'The name is missing', "Enter the creator's name");
    if (has('email')) {
      if (!str('email')) bad(S, n, 'email', 'The email is missing', "Enter the creator's email address");
      else if (!isEmail(str('email'))) bad(S, n, 'email', `"${str('email')}" is not a valid email address`, 'Use the form name@example.com');
    }
    const fee = (c: 'standard_fee' | 'max_fee') => {
      if (!has(c)) return null;
      if (!str(c)) { bad(S, n, c, `${c} is missing`, 'Enter a whole number of rupees, such as 10000'); return null; }
      const f = parseFee(get(c));
      if (f === null) { bad(S, n, c, `"${str(c)}" is not a whole number of rupees`, 'Enter a number such as 10000'); return null; }
      if (f <= 0 || f > 100_000_000) { bad(S, n, c, `${c} is ${f}`, f <= 0 ? 'Enter a fee above 0' : 'Enter a fee below 10 crore'); return null; }
      return f;
    };
    const std = fee('standard_fee'), max = fee('max_fee');
    if (std !== null && max !== null && max < std) bad(S, n, 'max_fee', `max_fee ${max} is below standard_fee ${std}`, 'Make max_fee the same as standard_fee or higher');
    creators.push({ creator_id: id, name: str('name'), email: str('email').toLowerCase(), niche: str('niche'), standard_fee: std ?? 0, max_fee: max ?? 0 });
  }

  const invitations: Invitation[] = [];
  const invIds = new Map<string, number>();
  const managers = new Set<string>();
  let campaignName: string | null = null;
  const canCheckCreators = cRows.length > 0 && cRows[0].get('creator_id') !== MISSING;
  for (const { n, get } of iRows) {
    const S = 'Invitations';
    const has = (c: string) => get(c) !== MISSING;
    const str = (c: string) => (has(c) ? text(get(c)) : '');
    const id = str('invite_id');
    if (has('invite_id')) {
      if (!id) bad(S, n, 'invite_id', 'The invite ID is missing', 'Give each invitation an ID such as INV-001');
      else if (invIds.has(id.toLowerCase())) bad(S, n, 'invite_id', `"${id}" is already used on row ${invIds.get(id.toLowerCase())}`, 'Use a different ID for each invitation');
      else invIds.set(id.toLowerCase(), n);
    }
    const cid = str('creator_id');
    let creatorId = cid;
    if (has('creator_id')) {
      if (!cid) bad(S, n, 'creator_id', 'The creator ID is missing', 'Enter an ID from the Creators sheet');
      else if (canCheckCreators && !ids.has(cid.toLowerCase())) bad(S, n, 'creator_id', `"${cid}" is not on the Creators sheet`, 'Add this creator to the Creators sheet or correct the ID');
      else creatorId = creators.find((c) => c.creator_id.toLowerCase() === cid.toLowerCase())?.creator_id ?? cid;
    }
    if (has('campaign') && !str('campaign')) bad(S, n, 'campaign', 'The campaign name is missing', 'Enter the campaign name');
    campaignName ??= str('campaign') || null;
    if (has('deliverables') && !str('deliverables')) bad(S, n, 'deliverables', 'The deliverables are missing', 'Say what to post, such as 1 Reel and 2 Stories');
    let date = '';
    if (has('post_deadline')) {
      const d = parseDate(get('post_deadline'));
      if (!str('post_deadline')) bad(S, n, 'post_deadline', 'The post deadline is missing', 'Enter a date such as 2026-12-15');
      else if (!d) bad(S, n, 'post_deadline', `"${str('post_deadline')}" is not a valid date`, 'Use YYYY-MM-DD, DD-MM-YYYY or DD/MM/YYYY');
      else if (d < todayIST(now)) bad(S, n, 'post_deadline', `The deadline ${d} is in the past`, 'Enter today or a later date');
      else date = d;
    }
    const mgr = str('manager_email').toLowerCase();
    if (has('manager_email')) {
      if (!mgr) bad(S, n, 'manager_email', 'The manager email is missing', "Enter the manager's email address");
      else if (!isEmail(mgr)) bad(S, n, 'manager_email', `"${mgr}" is not a valid email address`, 'Use the form name@example.com');
      else managers.add(mgr);
    }
    invitations.push({ invite_id: id, creator_id: creatorId, campaign: str('campaign'), deliverables: str('deliverables'), post_deadline: date, manager_email: mgr });
  }
  if (invitations.length > config.maxInvitations)
    errors.push({ sheet: 'Invitations', row: null, column: null, problem: `There are ${invitations.length} invitations and the limit is ${config.maxInvitations}`, fix: 'Split the roster into smaller files' });
  const names = [...new Set(invitations.map((i) => i.campaign).filter(Boolean))];
  if (names.length) campaignName = names.length > 2 ? `${names[0]} and ${names.length - 1} more` : names.join(' and ');
  return { errors, creators, invitations, managerEmails: [...managers], campaignName };
}
