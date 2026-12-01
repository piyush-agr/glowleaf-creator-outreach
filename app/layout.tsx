import type { ReactNode } from 'react';
import { Fraunces, Gloock, Inter, JetBrains_Mono } from 'next/font/google';
import { Shell } from '@/components/shell';
import './globals.css';

const inter = Inter({ subsets: ['latin', 'latin-ext'], variable: '--f-inter' });
const gloock = Gloock({ subsets: ['latin', 'latin-ext'], weight: '400', variable: '--f-gloock' });
const fraunces = Fraunces({ subsets: ['latin'], style: ['normal', 'italic'], axes: ['SOFT'], variable: '--f-fraunces' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--f-mono' });

export const metadata = { title: 'Glowleaf creator outreach', description: 'Lock every creator deal in one upload' };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en-IN" className={`${inter.variable} ${gloock.variable} ${fraunces.variable} ${mono.variable}`}><body><Shell>{children}</Shell></body></html>;
}
