import type { Metadata, Viewport } from 'next';
import { Noto_Sans_Bengali } from 'next/font/google';
import './globals.css';

const bengali = Noto_Sans_Bengali({
  subsets: ['bengali'],
  weight: ['400', '600', '700'],
  display: 'swap',
  variable: '--font-bengali',
});

export const metadata: Metadata = {
  title: 'রূপশ্রী সহায়ক',
  description: 'হরিণঘাটা ব্লকের রূপশ্রী আবেদন: যাচাই, এনকোয়ারি, অনুমোদন।',
  manifest: '/manifest.json',
  applicationName: 'রূপশ্রী সহায়ক',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#7a1f2b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" className={bengali.variable}>
      <body className={bengali.className}>{children}</body>
    </html>
  );
}
