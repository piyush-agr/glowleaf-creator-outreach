import ExcelJS from 'exceljs';
const C = ['creator_id', 'name', 'email', 'niche', 'standard_fee', 'max_fee'];
const I = ['invite_id', 'creator_id', 'campaign', 'deliverables', 'post_deadline', 'manager_email'];
async function make(path, creators, invitations) {
  const wb = new ExcelJS.Workbook();
  for (const [name, head, rows] of [['Creators', C, creators], ['Invitations', I, invitations]]) {
    const ws = wb.addWorksheet(name);
    ws.columns = head.map((h) => ({ header: h, width: h === 'email' || h === 'manager_email' || h === 'deliverables' ? 32 : 18 }));
    ws.getRow(1).font = { bold: true };
    rows.forEach((r) => ws.addRow(r));
  }
  await wb.xlsx.writeFile(path);
}
const deadline = process.argv[2] ?? '2027-03-31';
// "{tag}" style: pass an inbox to point every address at it, e.g. node scripts/make-rosters.mjs 2027-03-31 me@gmail.com out.xlsx
const inbox = process.argv[3];
const at = (t) => (inbox ? inbox.replace('@', `+${t}@`) : `${t}@example.com`);
const people = [['Riya Kapoor', 'Skincare', 10000, 14000], ['Arjun Mehta', 'Beauty', 12000, 16000], ['Sana Iyer', 'Lifestyle', 8000, 11000],
  ['Kabir Rao', 'Fitness', 9000, 12000], ['Meera Nair', 'Wellness', 15000, 20000], ['Dev Malhotra', 'Fashion', 11000, 13000]];
const creators = people.map(([n, niche, s, m], k) => [`C00${k + 1}`, n, at(n.toLowerCase().replace(' ', '.')), niche, s, m]);
const what = ['1 Reel and 2 Stories', '1 Reel', '3 Stories', '1 Reel and 1 Story', '2 Reels', '1 carousel post and 2 Stories'];
const invitations = creators.map((c, k) => [`INV-00${k + 1}`, c[0], 'Glow Serum Launch', what[k], deadline, inbox ?? 'manager@example.com']);
if (process.argv[4]) await make(process.argv[4], creators, invitations);
else {
  await make('public/glowleaf-template.xlsx', creators.slice(0, 1), invitations.slice(0, 1));
  await make('public/sample-roster.xlsx', creators, invitations);
}
