import type { Metadata } from 'next';
import './globals.css';
import { Analytics } from '@vercel/analytics/next';

export const metadata: Metadata = {
  title: '天水圍羽毛球場空位查詢',
  description: '即時查看天水圍區康文署羽毛球場可租用時段',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-HK">
      <body className="antialiased">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
