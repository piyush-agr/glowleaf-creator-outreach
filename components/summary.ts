export type Listed = { id: string; name: string; status: 'active' | 'settled' | 'rejected'; demo: boolean; created_at: string; hard_close_at: string | null; settled_at: string | null; error_count: number; file_name: string | null;
  invitations: { state: string; agreed_fee: number | null; standard_fee: number; at_max: boolean | null; closed_at: string | null; replied: boolean; contacted: boolean }[] };
export const count = (c: Listed, s: string) => c.invitations.filter((i) => i.state === s).length;
export const open = (c: Listed) => c.invitations.filter((i) => !['confirmed', 'declined', 'no_response', 'escalated'].includes(i.state)).length;
