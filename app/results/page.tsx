'use client';
import { useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ResultsTabs } from '@/components/results-tabs';
import { count, type Listed } from '@/components/summary';
import { Block, dateIST, Empty, inr, Roll, Skeleton, Trouble, usePoll } from '@/components/ui';

const OUT = [['confirmed', 'Confirmed', '#5C8A12'], ['no_response', 'No response', '#2F6FA8'], ['declined', 'Declined', '#8C8478'], ['escalated', 'Escalated', '#C47F0E']] as const;
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const avg = (v: number[]) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0);

const Chart = ({ title, children, h = 280 }: { title: string; children: React.ReactElement; h?: number }) => (
  <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card min-w-0 p-4"><h2 className="mb-3 text-lg">{title}</h2><ResponsiveContainer width="100%" height={h}>{children}</ResponsiveContainer></motion.section>
);

export default function Page() {
  const { data, error, reload } = usePoll<{ campaigns: Listed[] }>('/api/campaigns', 20000);
  const [demo, setDemo] = useState(true);
  const still = useReducedMotion();
  const camps = (data?.campaigns ?? []).filter((c) => c.status !== 'rejected' && (demo || !c.demo));
  const inv = camps.flatMap((c) => c.invitations.map((i) => ({ ...i, created: c.created_at })));
  const done = inv.filter((i) => ['confirmed', 'declined', 'no_response', 'escalated'].includes(i.state));
  const deals = done.filter((i) => i.state === 'confirmed' && i.agreed_fee != null);
  const contacted = inv.filter((i) => i.contacted);
  const times = done.filter((i) => i.closed_at && i.contacted).map((i) => (new Date(i.closed_at!).getTime() - new Date(i.created).getTime()) / 60000).sort((a, b) => a - b);
  const median = times.length ? Math.round((times[Math.floor((times.length - 1) / 2)] + times[Math.ceil((times.length - 1) / 2)]) / 2) : 0;
  const above = deals.filter((i) => i.agreed_fee! > i.standard_fee).length;
  const stats: [string, number, (n: number) => string, string][] = [
    ['Confirmed rate', pct(deals.length, done.length), (n) => `${n}%`, `${deals.length} of ${done.length} settled`],
    ['Response rate', pct(contacted.filter((i) => i.replied).length, contacted.length), (n) => `${n}%`, `of ${contacted.length} contacted`],
    ['Average agreed fee', avg(deals.map((i) => i.agreed_fee!)), inr, `standard for the same deals: ${inr(avg(deals.map((i) => i.standard_fee)))}`],
    ['Closed above standard', pct(above, deals.length), (n) => `${n}%`, 'Case baseline: about 1 in 4 closed above the approved rate. Code here never goes above max'],
    ['Deals at max', deals.filter((i) => i.at_max).length, String, 'where max is above standard'],
    ['Median time to close', median, (n) => `${n} min`, 'the case today: about 9 days a campaign'],
    ['Escalation rate', pct(done.filter((i) => i.state === 'escalated').length, done.length), (n) => `${n}%`, 'sent to the manager'],
  ];
  const overall = OUT.map(([s, label, fill]) => ({ label, fill, n: done.filter((i) => i.state === s).length }));
  const per = camps.slice(0, 8).reverse().map((c) => {
    const d = c.invitations.filter((i) => i.state === 'confirmed' && i.agreed_fee != null);
    return { id: c.id, name: dateIST(c.created_at), title: c.name, ...Object.fromEntries(OUT.map(([s]) => [s, count(c, s)])), standard: d.length ? avg(d.map((i) => i.standard_fee)) : null, agreed: d.length ? avg(d.map((i) => i.agreed_fee!)) : null } as Record<string, string | number | null>;
  });
  const anim = { isAnimationActive: !still, animationDuration: 900 };
  const axis = { tick: { fontSize: 12, fill: '#56615A' }, tickLine: false, axisLine: { stroke: '#E4DDD0' } };

  return (
    <div className="space-y-5">
      <Block tone="moss" title="Results">How outreach is performing against the way it was done before.<ResultsTabs on="results" /></Block>
      {error && <Trouble message={error.message} retry={reload} />}
      <label className="flex w-fit items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />Include demo campaigns</label>
      {!data ? !error && <Skeleton rows={4} h={110} /> : !done.length ? <Empty title="No settled invitations yet"><Link className="link" href="/">Upload a roster</Link> and results appear as creators answer.</Empty> : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{stats.map(([label, v, f, note], n) => (
            <motion.div key={label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.05 }} className="card lift p-4"><dt className="text-sm font-semibold text-muted">{label}</dt><dd className="mt-1 font-display text-4xl text-forest"><Roll value={v} format={f} /></dd><dd className="mt-1 text-xs text-muted">{note}</dd></motion.div>
          ))}</dl>
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart title="Outcomes, all campaigns"><BarChart data={overall} layout="vertical" margin={{ right: 32 }}><XAxis type="number" hide /><YAxis type="category" dataKey="label" width={96} {...axis} /><Tooltip cursor={{ fill: '#F3EFE6' }} /><Bar dataKey="n" name="Invitations" barSize={22} radius={[0, 4, 4, 0]} {...anim}>{overall.map((o) => <Cell key={o.label} fill={o.fill} />)}<LabelList dataKey="n" position="right" fill="#1C2420" fontSize={13} /></Bar></BarChart></Chart>
            <Chart title="Outcomes by campaign"><BarChart data={per}><CartesianGrid vertical={false} stroke="#EDE8DC" /><XAxis dataKey="name" {...axis} /><YAxis allowDecimals={false} width={30} {...axis} /><Tooltip cursor={{ fill: '#F3EFE6' }} /><Legend iconType="square" formatter={(v) => <span style={{ color: '#1C2420', fontSize: 12 }}>{v}</span>} />{OUT.map(([s, label, fill]) => <Bar key={s} dataKey={s} name={label} stackId="a" fill={fill} stroke="#FAF8F3" strokeWidth={2} maxBarSize={38} {...anim} />)}</BarChart></Chart>
          </div>
          <Chart title="Average agreed fee against standard, by campaign"><BarChart data={per} barGap={2}><CartesianGrid vertical={false} stroke="#EDE8DC" /><XAxis dataKey="name" {...axis} /><YAxis width={64} tickFormatter={(v) => inr(v)} {...axis} /><Tooltip cursor={{ fill: '#F3EFE6' }} formatter={(v) => inr(Number(v))} /><Legend iconType="square" formatter={(v) => <span style={{ color: '#1C2420', fontSize: 12 }}>{v}</span>} /><Bar dataKey="standard" name="Standard" fill="#B8860B" maxBarSize={30} radius={[4, 4, 0, 0]} {...anim} /><Bar dataKey="agreed" name="Agreed" fill="#1F7A55" maxBarSize={30} radius={[4, 4, 0, 0]} {...anim} /></BarChart></Chart>
          <div className="table-wrap"><table className="board"><caption className="sr-only">Results by campaign</caption><thead><tr><th>Campaign</th>{OUT.map(([s, l]) => <th key={s}>{l}</th>)}<th>Avg standard</th><th>Avg agreed</th><th>Download</th></tr></thead><tbody>{per.map((p) => <tr key={p.id as string}><td><Link className="link" href={`/c/${p.id}`}>{p.title}</Link><br /><span className="text-xs text-muted">{p.name}</span></td>{OUT.map(([s]) => <td key={s}>{p[s]}</td>)}<td>{inr(p.standard as number | null)}</td><td>{inr(p.agreed as number | null)}</td><td className="whitespace-nowrap"><a className="link" href={`/api/campaigns/${p.id}/export?format=xlsx`}>xlsx</a> · <a className="link" href={`/api/campaigns/${p.id}/export?format=csv`}>csv</a></td></tr>)}</tbody></table></div>
        </>
      )}
    </div>
  );
}
