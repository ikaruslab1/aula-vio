import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { AuthTransitionProvider } from '@/components/transitions/AuthTransitionProvider';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Shiro-03 · Aula interactiva en tiempo real',
  description:
    'Plataforma universitaria en tiempo real para presentaciones sincronizadas, quizzes interactivos, participación y analítica académica.',
};

export const viewport: Viewport = {
  themeColor: '#090a0f',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es-MX"
      className={`${inter.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="min-h-screen bg-[#090A0F] font-sans text-[#F3F4F8] selection:bg-blue-500/30 selection:text-white">
        <AuthTransitionProvider>{children}</AuthTransitionProvider>
      </body>
    </html>
  );
}
