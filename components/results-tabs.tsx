import Link from 'next/link';
export const ResultsTabs = ({ on }: { on: 'history' | 'results' }) => (
  <nav aria-label="History and results" className="mt-4 flex gap-2">{(['history', 'results'] as const).map((t) => <Link key={t} href={`/${t}`} aria-current={on === t ? 'page' : undefined} className={`rounded-full px-4 py-2 text-sm font-semibold ${on === t ? 'bg-cream text-moss' : 'inner-chip'}`}>{t === 'history' ? 'History' : 'Results'}</Link>)}</nav>
);
