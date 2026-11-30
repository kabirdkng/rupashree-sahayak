import type { Metadata, Viewport } from 'next';
import { Noto_Sans_Bengali } from 'next/font/google';
import './globals.css';

const bengali = Noto_Sans_Bengali({
  subsets: ['bengali'],
  weight: 'variable',
  display: 'swap',
  variable: '--font-bengali',
});

export const metadata: Metadata = {
  title: 'রূপশ্রী সহায়ক',
  description: 'হরিণঘাটা ব্লকের রূপশ্রী আবেদন: যাচাই, এনকোয়ারি, অনুমোদন।',
  manifest: '/manifest.json',
  applicationName: 'রূপশ্রী সহায়ক',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#7a1f2b',
};

// The nonce is read from the per-request CSP header set in `src/middleware.ts`. A
// prerendered page would be cached once and serve inline scripts without a nonce, so
// every route renders per request. This also keeps personalised HTML out of a shared
// cache. The tradeoff is accepted in docs/release/LCP_CSP_100_LIGHTHOUSE.md (5.2).
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" className={bengali.variable}>
      <body className={bengali.className}>{children}</body>
    </html>
  );
}
