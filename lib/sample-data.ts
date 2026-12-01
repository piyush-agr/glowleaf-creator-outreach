export const CREATOR_HEAD = ['creator_id', 'name', 'email', 'niche', 'standard_fee', 'max_fee'];
export const INVITE_HEAD = ['invite_id', 'creator_id', 'campaign', 'deliverables', 'post_deadline', 'manager_email'];
const PEOPLE = [['Riya Kapoor', 'Skincare', 10000, 14000], ['Arjun Mehta', 'Beauty', 12000, 16000], ['Sana Iyer', 'Lifestyle', 8000, 11000],
  ['Kabir Rao', 'Fitness', 9000, 12000], ['Meera Nair', 'Wellness', 15000, 20000], ['Dev Malhotra', 'Fashion', 11000, 13000]] as const;
const WORK = ['1 Reel and 2 Stories', '1 Reel', '3 Stories', '1 Reel and 1 Story', '2 Reels', '1 carousel post and 2 Stories'];
/** What to reply as each sample creator to see every outcome. */
export const SCRIPT = ['Yes, happy to do this!', 'Could you do 14,000?', 'My rate is 25,000. (Reply again with: 20,000 minimum)', 'Send nothing, to get "no response"', 'Yes, but I need category exclusivity', 'Hmm, interesting. (Reply again with: let me see)'];

export function sampleRows(inbox: string, deadline: string) {
  const at = (t: string) => inbox.replace(/(\+[^@]*)?@/, `+${t}@`);
  const creators = PEOPLE.map(([n, niche, s, m], k) => [`C00${k + 1}`, n, at(n.toLowerCase().replace(' ', '.')), niche, s, m]);
  const invitations = creators.map((c, k) => [`INV-00${k + 1}`, c[0], 'Glow Serum Launch', WORK[k], deadline, inbox]);
  return { creators, invitations };
}
