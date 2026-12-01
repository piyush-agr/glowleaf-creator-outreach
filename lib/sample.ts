import ExcelJS from 'exceljs';
import { CREATOR_HEAD, INVITE_HEAD, sampleRows } from './sample-data';

/** The six-creator sample, with every address pointed at +tags of one inbox. */
export async function sampleWorkbook(inbox: string, now: Date): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const { creators, invitations } = sampleRows(inbox, new Date(now.getTime() + 21 * 86400_000).toISOString().slice(0, 10));
  for (const [name, head, rows] of [['Creators', CREATOR_HEAD, creators], ['Invitations', INVITE_HEAD, invitations]] as const) {
    const ws = wb.addWorksheet(name);
    ws.columns = head.map((h) => ({ header: h, width: h.includes('email') || h === 'deliverables' ? 34 : 18 }));
    ws.getRow(1).font = { bold: true };
    rows.forEach((r) => ws.addRow(r));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
