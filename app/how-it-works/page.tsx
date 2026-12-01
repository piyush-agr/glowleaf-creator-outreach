import Link from 'next/link';
import { Diagram, Grid } from '@/components/component-map';
import { Block } from '@/components/ui';

const RULES = [
  ['First offer', 'Their standard fee'], ['Asks for more, up to max', 'Agreed'], ['Asks above max', 'One offer at exactly max. Still more: a polite no'],
  ['A deal', 'Only a clear yes to a specific fee'], ['Exclusivity, ad rights or any uncovered term', 'Neither agreed nor refused. Escalated to the manager'],
  ['Unclear reply', 'One clarification. Still unclear: no'], ['No reply', 'One reminder, then NO_RESPONSE and no more contact'], ['Asks not to be emailed', 'Never emailed again, in any campaign'],
];
const AI = ['Reads the stripped reply', 'Names the intent and any fee', 'Quotes its evidence word for word', 'Flags terms the brief does not cover'];
const CODE = ['Matches the reply to an invitation', 'Honours unsubscribes, auto-replies and bounces', 'Checks the quote and fee really appear in the reply', 'Decides every fee, status and timer', 'Writes every email from templates', 'Blocks any fee above max, twice', 'Never tells the AI the max fee'];

export default function Page() {
  return (
    <div className="space-y-8">
      <Block tone="teal" title="How it works">The AI reads. Code decides. A person makes the calls the brief does not cover. <Link className="underline underline-offset-4" href="/api-docs">API reference</Link></Block>
      <section><h2 className="mb-3 text-2xl">Component map</h2><Grid /></section>
      <section><h2 className="mb-3 text-2xl">The same map as a flow</h2><Diagram /></section>
      <section><h2 className="mb-3 text-2xl">The rules</h2><div className="table-wrap"><table className="board"><thead><tr><th>Situation</th><th>What happens</th></tr></thead><tbody>{RULES.map(([a, b]) => <tr key={a}><td className="font-semibold">{a}</td><td>{b}</td></tr>)}</tbody></table></div></section>
      <section className="grid gap-4 md:grid-cols-2">{([['The AI', AI], ['Code', CODE]] as const).map(([t, list]) => <div key={t} className="card p-5"><h2 className="text-xl">{t}</h2><ul className="mt-3 list-disc space-y-1.5 pl-5">{list.map((x) => <li key={x}>{x}</li>)}</ul></div>)}</section>
    </div>
  );
}
