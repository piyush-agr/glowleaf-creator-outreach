'use client';
import Link from 'next/link';
import { CampaignRows } from '@/components/campaign-list';
import type { Listed } from '@/components/summary';
import { Block, Empty, Skeleton, Trouble, usePoll } from '@/components/ui';

export default function Page() {
  const { data, error, reload } = usePoll<{ campaigns: Listed[] }>('/api/campaigns', 10000);
  const live = data?.campaigns.filter((c) => c.status !== 'rejected') ?? [];
  return (
    <div className="space-y-5">
      <Block tone="teal" title="Campaigns">Open a campaign to watch it live, creator by creator.</Block>
      {error && <Trouble message={error.message} retry={reload} />}
      {!data ? !error && <Skeleton rows={5} h={62} /> : live.length ? <CampaignRows items={live} /> : <Empty title="No campaigns yet"><Link className="link" href="/">Upload your first roster</Link></Empty>}
    </div>
  );
}
