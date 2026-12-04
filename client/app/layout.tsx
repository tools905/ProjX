import type { Metadata } from 'next';
import './prototype.css';
import './redesign.css';

export const metadata: Metadata = { title: 'ProjX', description: 'Assessment Studio' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-px="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;600&family=IBM+Plex+Mono:wght@400;600&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
