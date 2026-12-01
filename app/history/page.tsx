'use client';
import Link from 'next/link';
import { motion } from 'motion/react';
import { ResultsTabs } from '@/components/results-tabs';
import { count, open, type Listed } from '@/components/summary';
import { Block, dateIST, Empty, ErrorChip, Skeleton, Trouble, usePoll } from '@/components/ui';

export default function Page() {
  const { data, error, reload } = usePoll<{ campaigns: Listed[] }>('/api/campaigns', 15000);
  return (
    <div className="space-y-5">
      <Block tone="moss" title="History">Every campaign, with its counts and downloads.<ResultsTabs on="history" /></Block>
      {error && <Trouble message={error.message} retry={reload} />}
      {!data ? !error && <Skeleton rows={6} /> : !data.campaigns.length ? <Empty title="No campaigns yet"><Link className="link" href="/">Upload your first roster</Link></Empty> : (
        <div className="table-wrap"><table className="board"><thead><tr><th>Campaign</th><th>Uploaded</th><th>Status</th><th>Confirmed</th><th>Declined</th><th>No response</th><th>Escalated</th><th>Open</th><th>Download</th></tr></thead>
          <tbody>{data.campaigns.map((c, n) => (
            <motion.tr key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(n, 15) * 0.035 }}>
              <td className="min-w-[14rem]"><Link className="link font-semibold" href={`/c/${c.id}`}>{c.name}</Link>{c.demo && <span className="ml-2 rounded-full bg-cream px-2 py-0.5 text-xs">demo</span>}</td>
              <td className="whitespace-nowrap">{dateIST(c.created_at)}</td>
              <td>{c.status === 'rejected' ? <ErrorChip>Rejected</ErrorChip> : <span className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold">{c.status === 'settled' ? 'Settled' : 'Running'}</span>}</td>
              {c.status === 'rejected' ? <td colSpan={5} className="text-muted">{c.error_count} problems, nothing sent</td> : <>{['confirmed', 'declined', 'no_response', 'escalated'].map((s) => <td key={s} className="tabular-nums">{count(c, s)}</td>)}<td className="tabular-nums">{open(c)}</td></>}
              <td className="whitespace-nowrap">{c.status !== 'rejected' && <><a className="link" href={`/api/campaigns/${c.id}/export?format=xlsx`}>xlsx</a> · <a className="link" href={`/api/campaigns/${c.id}/export?format=csv`}>csv</a></>}</td>
            </motion.tr>
          ))}</tbody></table></div>
      )}
    </div>
  );
}
