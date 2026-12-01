import Link from 'next/link';
export default function NotFound() {
  return <div className="card p-8 text-center"><h1 className="text-2xl">Nothing here</h1><p className="mt-2 text-muted">That page does not exist.</p><Link className="btn btn-ghost mt-5" href="/">Go to upload</Link></div>;
}
