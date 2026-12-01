import { expect, it, describe } from 'vitest';
import ExcelJS from 'exceljs';
import { parseDate, parseFee, readRoster } from '../lib/roster';
import { book, CH, creator, IH, invite, T0 } from './helpers';

const check = async (cs: Record<string, unknown>[], is: Record<string, unknown>[], o = {}) => readRoster(await book(cs, is, o), T0);
const ok = [creator(1)], okI = [invite(1)];

it.each([['10,000', 10000], ['₹10000', 10000], ['10000.0', 10000], [10000, 10000], ['Rs. 12,500', 12500], ['1,20,000', 120000], ['ten', null], ['10k', null], ['', null], [10.5, null], ['-5', -5]])('fee %s', (v, want) => expect(parseFee(v)).toBe(want));
it.each([[new Date('2026-12-15T00:00:00Z'), '2026-12-15'], [46371, '2026-12-15'], ['46371', '2026-12-15'], ['2026-12-15', '2026-12-15'], ['15-12-2026', '2026-12-15'], ['15/12/2026', '2026-12-15'], ['31/02/2026', null], ['12/15/2026', null], ['soon', null], ['', null]])('date %s', (v, want) => expect(parseDate(v)).toBe(want));

describe('accepts', () => {
  it('the official shape', async () => { const r = await check(ok, okI); expect(r.errors).toEqual([]); expect(r.invitations[0].post_deadline).toBe('2026-12-15'); });
  it('other case, spaces, extra and reordered columns, blank rows', async () => {
    const r = await check([creator(1), {}, creator(2)], okI, { cn: ' creators ', in: 'INVITATIONS', ch: ['notes', ...CH].reverse().map((h) => ` ${h.toUpperCase()} `) });
    expect(r.errors).toEqual([]); expect(r.creators).toHaveLength(2);
  });
  it('fees as text and serial or cell dates', async () => {
    const r = await check([creator(1, { standard_fee: '₹10,000', max_fee: '14000.0' })], [invite(1, { post_deadline: 46371 }), invite(2, { creator_id: 'C001', post_deadline: new Date('2026-12-15T00:00:00Z') })]);
    expect(r.errors).toEqual([]); expect(r.creators[0].max_fee).toBe(14000); expect(r.invitations.map((i) => i.post_deadline)).toEqual(['2026-12-15', '2026-12-15']);
  });
  it('a creator invited twice and a creator with no invitation', async () => expect((await check([creator(1), creator(2)], [invite(1), invite(2, { creator_id: 'C001' })])).errors).toEqual([]));
  it('a deadline of today', async () => expect((await check(ok, [invite(1, { post_deadline: '2026-12-01' })])).errors).toEqual([]));
  it('hyperlink and formula cells', async () => {
    const r = await check([creator(1, { email: { text: 'c1@example.com', hyperlink: 'mailto:c1@example.com' }, max_fee: { formula: 'E2+4000', result: 14000 } })], okI);
    expect(r.errors).toEqual([]);
  });
});

describe('rejects the file', () => {
  it.each([['empty', Buffer.alloc(0), /empty/], ['renamed text', Buffer.from('hello'), /not an Excel/], ['password', Buffer.from('d0cf11e0a1b11ae100', 'hex'), /password/], ['corrupt', Buffer.from('PK\x03\x04junkjunk'), /corrupt/]])('%s', async (_, b, re) =>
    expect((await readRoster(b, T0)).errors[0].problem).toMatch(re));
  it('missing sheets', async () => {
    expect((await check(ok, okI, { cn: null })).errors[0]).toMatchObject({ sheet: 'Creators' });
    expect((await check(ok, okI, { in: null })).errors[0]).toMatchObject({ sheet: 'Invitations' });
    const wb = new ExcelJS.Workbook(); wb.addWorksheet('Other');
    expect((await readRoster(Buffer.from(await wb.xlsx.writeBuffer()), T0)).errors).toHaveLength(2);
  });
  it('no rows', async () => { expect((await check([], okI)).errors.map((e) => e.problem).join()).toMatch(/no data rows/); expect((await check(ok, [])).errors[0].problem).toMatch(/no data rows/); });
  it.each(CH)('missing Creators column %s', async (c) => expect((await check(ok, okI, { ch: CH.filter((x) => x !== c) })).errors[0]).toMatchObject({ sheet: 'Creators', column: c }));
  it.each(IH)('missing Invitations column %s', async (c) => expect((await check(ok, okI, { ih: IH.filter((x) => x !== c) })).errors[0]).toMatchObject({ sheet: 'Invitations', column: c }));
  it('more than 100 invitations', async () => expect((await check(ok, Array.from({ length: 101 }, (_, i) => invite(i, { invite_id: `I${i}`, creator_id: 'C001' })))).errors[0].problem).toMatch(/limit is 100/));
});

describe('rejects rows', () => {
  it.each([
    ['creator_id', '', /missing/], ['name', '', /missing/], ['email', '', /missing/], ['email', 'nope@', /not a valid/], ['email', 'a b@x.com', /not a valid/],
    ['standard_fee', '', /missing/], ['standard_fee', 'ten', /whole number/], ['standard_fee', 0, /is 0/], ['max_fee', -1, /-1/], ['max_fee', '', /missing/], ['max_fee', 9000, /below standard/],
  ])('creator %s = %s', async (col, v, re) => {
    const e = (await check([creator(1, { [col]: v })], okI)).errors.find((x) => x.sheet === 'Creators')!;
    expect(e).toMatchObject({ row: 2, column: col }); expect(e.problem).toMatch(re); expect(e.fix).toBeTruthy();
  });
  it.each([
    ['invite_id', '', /missing/], ['creator_id', '', /missing/], ['creator_id', 'C999', /not on the Creators/], ['campaign', '', /missing/], ['deliverables', '', /missing/],
    ['post_deadline', '', /missing/], ['post_deadline', 'soon', /not a valid date/], ['post_deadline', '2026-11-30', /past/], ['manager_email', '', /missing/], ['manager_email', 'x', /not a valid/],
  ])('invitation %s = %s', async (col, v, re) => {
    const e = (await check(ok, [invite(1, { [col]: v })])).errors[0];
    expect(e).toMatchObject({ sheet: 'Invitations', row: 2, column: col }); expect(e.problem).toMatch(re);
  });
  it('duplicate IDs', async () => {
    const r = await check([creator(1), creator(1)], [invite(1), invite(1)]);
    expect(r.errors.map((e) => [e.sheet, e.row, e.column])).toEqual([['Creators', 3, 'creator_id'], ['Invitations', 3, 'invite_id']]);
  });
  it('collects every error in one pass', async () => {
    const r = await check([creator(1, { email: '', max_fee: 1 }), creator(2, { name: '' })], [invite(1, { campaign: '', post_deadline: 'x' }), invite(2, { manager_email: 'boss@example.com' })]);
    expect(r.errors).toHaveLength(5); expect(r.managerEmails).toEqual(['manager@example.com', 'boss@example.com']);
  });
  it('line breaks in a cell cannot reach an email header', async () => expect((await check(ok, [invite(1, { campaign: 'Glow\r\nBcc: x@y.z' })])).invitations[0].campaign).toBe('Glow Bcc: x@y.z'));
});
