'use client';
import { useEffect, useRef } from 'react';

const COLOURS = ['#2F3A1E', '#58662F', '#889063', '#C3CF80', '#E5D7C4'];

/** A slowly turning cloud of moss under a shaft of light. Drawn here, with no image files. No mouse interaction yet. */
export function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, g = canvas.getContext('2d');
    if (!g) return;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const small = window.innerWidth < 700;
    // clumps of points on a lumpy sphere, so it reads as moss rather than a ball
    const clumps = Array.from({ length: small ? 260 : 520 }, () => {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u);
      const x = q * Math.cos(a), y = u, z = q * Math.sin(a);
      const lump = 1 + 0.26 * Math.sin(x * 4.3 + y * 2.3) * Math.cos(z * 3.6) + 0.12 * Math.sin(y * 8 + z * 6) - rnd() * 0.18;
      return { x: x * lump * 1.28, y: y * lump * 0.8, z: z * lump, r: 0.05 + rnd() * 0.09, tone: Math.sin(x * 7 + z * 5) * 0.22 };
    });
    const pts = clumps.flatMap((k) => Array.from({ length: 36 }, () => {
      const dx = (rnd() + rnd() - 1) * k.r * (rnd() < 0.03 ? 3.5 : 1.15), dy = (rnd() + rnd() - 1) * k.r * 1.15, dz = (rnd() + rnd() - 1) * k.r * 1.15;
      // lit from above: the top of each clump and of the whole cloud is brighter
      const light = Math.max(0, Math.min(1, 0.4 - (k.y + dy) * 0.5 - (dy / k.r) * 0.2 + k.tone + (rnd() - 0.5) * 0.22));
      return { x: k.x + dx, y: k.y + dy, z: k.z + dz, c: rnd() < 0.006 ? 4 : Math.min(3, Math.floor(light * 4)), s: 1.4 + rnd() * 2.6 };
    }));
    let w = 0, h = 0, raf = 0, last = 0;
    const draw = (t: number) => {
      g.clearRect(0, 0, w, h);
      const turn = t / 26000, R = Math.min(w * (small ? 0.42 : 0.23), h * 0.37), cx = w * (small ? 0.64 : 0.6), cy = h * (small ? 0.76 : 0.5) + Math.sin(t / 5200) * 8;
      const cos = Math.cos(turn), sin = Math.sin(turn);
      const body = g.createRadialGradient(cx, cy - R * 0.35, R * 0.1, cx, cy, R * 1.35);
      body.addColorStop(0, 'rgb(136 144 99 / .55)'); body.addColorStop(0.55, 'rgb(53 64 36 / .45)'); body.addColorStop(1, 'rgb(27 33 17 / 0)');
      g.globalAlpha = 1; g.fillStyle = body; g.fillRect(cx - R * 1.4, cy - R * 1.4, R * 2.8, R * 2.8);
      for (const p of pts) {
        const x = p.x * cos - p.z * sin, z = p.x * sin + p.z * cos;
        const depth = (z + 1.8) / 3.2;
        g.globalAlpha = Math.max(0.08, Math.min(0.92, depth * depth * 1.1)) * (small ? 0.65 : 1);
        g.fillStyle = COLOURS[p.c];
        const size = p.s * (0.5 + depth);
        g.fillRect(cx + x * R, cy + p.y * R, size, size);
      }
    };
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const loop = (t: number) => { raf = requestAnimationFrame(loop); if (t - last > 40) { last = t; draw(t); } };
    const start = () => { cancelAnimationFrame(raf); draw(9000); if (!still.matches) raf = requestAnimationFrame(loop); };
    const size = () => {
      const d = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth; h = window.innerHeight; canvas.width = w * d; canvas.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); start();
    };
    size();
    window.addEventListener('resize', size);
    still.addEventListener('change', start);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); still.removeEventListener('change', start); };
  }, []);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" style={{ background: 'radial-gradient(120% 90% at 50% -10%,#55623a 0%,#354024 34%,#222a16 66%,#141a0c 100%)' }}>
      <div className="absolute left-1/2 top-[-20%] h-[85%] w-[46%] -translate-x-1/2 rotate-[8deg] blur-3xl"><div className="h-full w-full" style={{ background: 'linear-gradient(180deg,rgb(229 215 196 / .34),rgb(183 194 124 / .12) 55%,transparent)', clipPath: 'polygon(38% 0,62% 0,100% 100%,0 100%)' }} /></div>
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-0" style={{ background: 'radial-gradient(90% 80% at 50% 45%,transparent 45%,rgb(12 15 6 / .55) 100%)' }} />
    </div>
  );
}
