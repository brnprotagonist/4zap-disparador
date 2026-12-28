import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';
import './pulso.css';

const fontePulso = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--fonte-pulso',
  display: 'swap',
});

export const metadata: Metadata = {
  title: '4zap',
  description: 'Painel de disparo de mensagens pelo WhatsApp oficial.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${fontePulso.variable} azul`}>
      <body>{children}</body>
    </html>
  );
}
