import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Shopee Video Grabber',
  description: 'Find Shopee product video links and create copy-ready captions and hashtags.'
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#101014' };

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
