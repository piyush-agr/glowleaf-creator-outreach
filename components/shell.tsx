'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { BarChart3, BookOpen, Home, LayoutList, Leaf, Mail, MailCheck } from 'lucide-react';
import { EASE } from './ui';

const Demo = createContext<{ demo: boolean; setDemo: (v: boolean) => void }>({ demo: false, setDemo: () => {} });
export const useDemo = () => useContext(Demo);
const Toast = createContext<(m: string) => void>(() => {});
export const useToast = () => useContext(Toast);
/** Called whenever a page sees a new email go out, so the envelope can fly to the Mail tab. */
export const announceSent = () => window.dispatchEvent(new Event('gl:sent'));

/** Static for now. Kept as its own component so it can become interactive later. */
export function Backdrop() {
  const leaf = (cls: string) => <div className={`absolute blur-3xl ${cls}`} />;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" style={{ background: 'linear-gradient(160deg,#FAF8F3 0%,#F3EFE6 30%,#DCE9DF 68%,#E7F5EC 100%)' }}>
      {leaf('left-[-8%] top-[8%] h-[34rem] w-[22rem] rotate-[28deg] rounded-[100%_0_100%_0] bg-[#9FC4AA]/50')}
      {leaf('right-[-6%] top-[28%] h-[28rem] w-[18rem] -rotate-[35deg] rounded-[0_100%_0_100%] bg-[#BFE3CF]/70')}
      {leaf('bottom-[-12%] left-[30%] h-[24rem] w-[30rem] rotate-[12deg] rounded-[100%_0_100%_0] bg-[#E9C77B]/25')}
      {leaf('right-[24%] top-[-14%] h-[20rem] w-[14rem] rotate-[60deg] rounded-[100%_0_100%_0] bg-[#7FA98C]/30')}
    </div>
  );
}

const NAV = [
  { href: '/', label: 'Home', Icon: Home, match: (p: string) => p === '/' },
  { href: '/c', label: 'Campaigns', Icon: LayoutList, match: (p: string) => p.startsWith('/c') },
  { href: '/mail', label: 'Mail', Icon: Mail, match: (p: string) => p === '/mail' },
  { href: '/history', label: 'Results', Icon: BarChart3, match: (p: string) => p === '/history' || p === '/results' },
  { href: '/how-it-works', label: 'Guide', Icon: BookOpen, match: (p: string) => p === '/how-it-works' || p === '/api-docs' },
];

function Envelope() {
  const [flights, set] = useState<{ id: number; x: number; y: number }[]>([]);
  useEffect(() => {
    let n = 0;
    const fly = () => {
      const t = document.getElementById('nav-mail')?.getBoundingClientRect();
      if (t) set((f) => (f.length > 2 ? f : [...f, { id: ++n + Date.now(), x: t.x + t.width / 2, y: t.y + t.height / 2 }]));
    };
    window.addEventListener('gl:sent', fly);
    return () => window.removeEventListener('gl:sent', fly);
  }, []);
  return (
    <>{flights.map((f) => (
      <motion.div key={f.id} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[70] grid h-10 w-10 place-items-center rounded-full bg-forest text-gold"
        initial={{ x: window.innerWidth / 2 - 20, y: window.innerHeight * 0.55, scale: 1.4, opacity: 0, rotateX: 70 }}
        animate={{ x: [null, window.innerWidth / 2 - 20, f.x - 20], y: [null, window.innerHeight * 0.45, f.y - 20], scale: [1.4, 1.1, 0.4], opacity: [0, 1, 0.2], rotateX: [70, 0, 0] }}
        transition={{ duration: 1.1, ease: EASE }} onAnimationComplete={() => set((a) => a.filter((x) => x.id !== f.id))}><MailCheck size={20} /></motion.div>
    ))}</>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [demo, set] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; m: string }[]>([]);
  useEffect(() => set(localStorage.getItem('gl-demo') === '1'), []);
  const setDemo = (v: boolean) => { set(v); localStorage.setItem('gl-demo', v ? '1' : '0'); };
  const toast = (m: string) => { const id = Date.now() + Math.random(); setToasts((t) => [...t, { id, m }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000); };
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.22, ease: EASE }}>
      <Demo.Provider value={{ demo, setDemo }}><Toast.Provider value={toast}>
        <Backdrop />
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-lg focus:bg-forest focus:px-3 focus:py-2 focus:text-cream">Skip to content</a>
        <div className="sticky top-0 z-40 px-3 pt-3">
          <nav aria-label="Main" className="glass !bg-paper/85 mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-3 gap-y-1 !rounded-2xl px-3 py-2">
            <Link href="/" className="flex items-center gap-2 font-title text-lg font-semibold text-forest"><span className="grid h-8 w-8 place-items-center rounded-full bg-forest text-gold"><Leaf size={17} aria-hidden /></span><span>Glowleaf</span></Link>
            <ul className="order-3 flex w-full justify-between gap-1 md:order-2 md:ml-4 md:w-auto md:justify-start">
              {NAV.map(({ href, label, Icon, match }) => {
                const on = match(path);
                return (
                  <li key={href}><Link href={href} id={href === '/mail' ? 'nav-mail' : undefined} aria-current={on ? 'page' : undefined}
                    className={`relative flex flex-col items-center gap-0.5 rounded-full px-2.5 py-1.5 text-[11px] font-semibold sm:flex-row sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-sm ${on ? 'text-cream' : 'text-forest hover:bg-white/50'}`}>
                    {on && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-forest" transition={{ duration: 0.28, ease: EASE }} />}
                    <Icon size={16} aria-hidden className="relative" /><span className="relative">{label}</span>
                  </Link></li>
                );
              })}
            </ul>
            <label className="order-2 ml-auto flex cursor-pointer items-center gap-2 text-sm font-semibold text-forest md:order-3">
              Demo mode
              <input type="checkbox" role="switch" checked={demo} onChange={(e) => setDemo(e.target.checked)} className="peer sr-only" />
              <span aria-hidden className={`flex h-6 w-11 items-center rounded-full border border-[#2F4A3C] p-0.5 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-link ${demo ? 'justify-end bg-forest' : 'justify-start bg-white'}`}>
                <motion.span layout transition={{ duration: 0.2, ease: EASE }} className={`h-[18px] w-[18px] rounded-full ${demo ? 'bg-gold' : 'bg-[#2F4A3C]'}`} />
              </span>
            </label>
          </nav>
          <AnimatePresence>{demo && (
            <motion.div initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} className="glass banner-shimmer mx-auto mt-2 max-w-[1240px] !rounded-full px-4 py-1.5 text-center text-sm font-semibold text-forest" role="status">
              Demo mode: new uploads use 1-minute timers and a 6-minute hard close. Emails are still real.
            </motion.div>
          )}</AnimatePresence>
        </div>
        <main id="main" className="mx-auto max-w-[1240px] px-3 pb-24 pt-5">{children}</main>
        <Envelope />
        <div aria-live="polite" className="fixed bottom-4 right-4 z-[75] flex flex-col gap-2">
          <AnimatePresence>{toasts.map((t) => <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }} className="glass max-w-xs !rounded-2xl px-4 py-3 text-sm font-semibold text-forest">{t.m}</motion.div>)}</AnimatePresence>
        </div>
      </Toast.Provider></Demo.Provider>
    </MotionConfig>
  );
}
