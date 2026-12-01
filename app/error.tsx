'use client';
export default function Error({ reset }: { reset: () => void }) {
  return <div className="card p-8 text-center"><h1 className="text-2xl">This page hit a problem</h1><p className="mt-2 text-muted">Your campaigns are safe, and outreach keeps running in the background.</p><button className="btn btn-ghost mt-5" onClick={reset}>Reload this page</button></div>;
}
