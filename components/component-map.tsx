'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ACTORS, BOXES, EDGES, mermaidSource, STAGES } from '@/lib/component-map';

export function Grid() {
  const ref = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<string[]>([]);
  useEffect(() => {
    const draw = () => {
      const root = ref.current;
      if (!root) return;
      const base = root.getBoundingClientRect();
      const box = (id: string) => { const r = root.querySelector(`[data-box="${id}"]`)!.getBoundingClientRect(); return { l: r.left - base.left, r: r.right - base.left, t: r.top - base.top, b: r.bottom - base.top, x: r.left - base.left + r.width / 2, y: r.top - base.top + r.height / 2 }; };
      setPaths(EDGES.map(([a, b]) => {
        const s = box(a), e = box(b);
        if (e.l > s.r) return `M${s.r},${s.y} C${s.r + 30},${s.y} ${e.l - 30},${e.y} ${e.l},${e.y}`;
        if (e.r < s.l) return `M${s.l},${s.y} C${s.l - 30},${s.y} ${e.r + 30},${e.y} ${e.r},${e.y}`;
        const down = e.t > s.b, y1 = down ? s.b : s.t, y2 = down ? e.t : e.b;
        return `M${s.x},${y1} C${s.x},${(y1 + y2) / 2} ${e.x},${(y1 + y2) / 2} ${e.x},${y2}`;
      }));
    };
    draw();
    const o = new ResizeObserver(draw);
    o.observe(ref.current!);
    document.fonts?.ready.then(draw);
    return () => o.disconnect();
  }, []);
  return (
    <div className="table-wrap" tabIndex={0} aria-label="Component map grid, scrolls sideways">
      <div ref={ref} className="relative grid min-w-[1150px] grid-cols-[170px_repeat(6,1fr)]">
        <div className="border-b border-line bg-cream p-3 text-xs font-semibold">Actor</div>
        {STAGES.map((s) => <div key={s} className={`border-b border-l border-line p-3 text-xs font-semibold ${s === 'AI' ? 'bg-sage' : 'bg-cream'}`}>{s}</div>)}
        {ACTORS.map(([id, name, role]) => (
          <Fragment key={id}>
            <div className="border-b border-line p-3"><b className="text-sm">{name}</b><p className="text-xs text-muted">{role}</p></div>
            {STAGES.map((s) => <div key={s} className={`flex flex-col justify-center gap-3 border-b border-l border-line px-5 py-4 ${s === 'AI' ? 'bg-sage/30' : ''}`}>
              {BOXES.filter((b) => b.actor === id && b.stage === s).map((b) => <div key={b.id} data-box={b.id} className={`relative z-10 rounded-lg border p-2 text-xs leading-snug ${b.gate ? 'border-2 border-[#7A4300] bg-[#FBEBCF] font-semibold text-[#7A4300]' : b.stage === 'AI' ? 'border-forest bg-forest text-cream' : 'border-[#2F4A3C] bg-white'}`}>{b.text}</div>)}
            </div>)}
          </Fragment>
        ))}
        <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full"><defs><marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#1A5A3E" /></marker></defs>
          {paths.map((d, i) => <motion.path key={i} d={d} fill="none" stroke="#1A5A3E" strokeWidth={1.5} strokeOpacity={0.75} markerEnd="url(#arrow)" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: i * 0.08, duration: 0.5 }} />)}</svg>
      </div>
    </div>
  );
}

export function Diagram() {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const m = (await import('mermaid')).default;
        m.initialize({ startOnLoad: false, theme: 'base', themeVariables: { primaryColor: '#DCE9DF', primaryBorderColor: '#2F4A3C', primaryTextColor: '#1C2420', lineColor: '#1A5A3E', clusterBkg: '#FAF8F3', clusterBorder: '#E4DDD0', fontSize: '13px' } });
        const { svg } = await m.render('component-map-svg', mermaidSource());
        if (ref.current) ref.current.innerHTML = svg;
      } catch { setFailed(true); }
    })();
  }, []);
  return <div className="table-wrap p-4" tabIndex={0} aria-label="Component map diagram, scrolls sideways">{failed ? <pre className="text-xs">{mermaidSource()}</pre> : <div ref={ref} className="mermaid-box">Drawing the diagram…</div>}</div>;
}
