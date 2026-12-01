import type { ReactNode } from 'react';
import './globals.css';
export const metadata = { title: 'Glowleaf creator outreach', description: 'Lock every creator deal in one upload' };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
