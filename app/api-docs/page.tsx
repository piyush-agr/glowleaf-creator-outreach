import Link from 'next/link';
import { Block } from '@/components/ui';
import { ENDPOINTS } from '@/lib/api-docs';
export default function Page() {
  return (
    <div className="space-y-5">
      <Block tone="teal" title="API reference">CORS is open. Bad input never returns a 500. <Link className="underline underline-offset-4" href="/how-it-works">How it works</Link></Block>
      {ENDPOINTS.map((e) => <section key={e.method + e.path} className="card p-5"><h2 className="break-all !font-mono text-base font-semibold"><span className="mr-2 rounded-full bg-sage px-2.5 py-1 text-xs text-forest">{e.method}</span>{e.path}</h2><p className="mt-2 text-muted">{e.about}</p><pre className="mt-3 overflow-x-auto rounded-lg bg-forest p-3 font-mono text-xs text-cream" tabIndex={0}>{e.curl}</pre></section>)}
    </div>
  );
}
