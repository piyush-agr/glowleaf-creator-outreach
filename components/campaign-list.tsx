'use client';
import Link from 'next/link';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { count, open, type Listed } from './summary';
import { dateIST, ErrorChip, STATES } from './ui';

export function CampaignRows({ items }: { items: Listed[] }) {
  return (
    <ul className="table-wrap divide-y divide-line">
      {items.map((c, n) => (
        <motion.li key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(n, 12) * 0.04 }}>
          <Link href={`/c/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-cream">
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{c.name}</span><span className="text-sm text-muted">{dateIST(c.created_at)}{c.demo ? ' · demo' : ''}</span></span>
            {c.status === 'rejected' ? <ErrorChip>Rejected: {c.error_count} {c.error_count === 1 ? 'problem' : 'problems'}</ErrorChip> : (
              <span className="flex flex-wrap items-center gap-1.5">
                {open(c) > 0 && <span className="rounded-full border border-[#2F4A3C] bg-white px-2.5 py-1 text-xs font-semibold">{open(c)} in progress</span>}
                {(['confirmed', 'declined', 'no_response', 'escalated'] as const).map((s) => { const k = count(c, s); const m = STATES[s]; return k > 0 && <span key={s} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${m.style}`}>{m.Icon && <m.Icon size={12} aria-hidden />}{k} {m.label.toLowerCase()}</span>; })}
              </span>
            )}
            <ArrowRight size={16} aria-hidden className="text-link" />
          </Link>
        </motion.li>
      ))}
    </ul>
  );
}
