import { GeistMono } from 'geist/font/mono';
import localFont from 'next/font/local';
import { ThemeProvider } from './_components/ui/theme-provider.jsx';
import './globals.css';

// Atkinson Hyperlegible Next (SIL OFL 1.1, app/fonts/AtkinsonHyperlegibleNext-OFL.txt): the text face; Geist Mono for
// labels, codes and the footer's ASCII shapes.
const sans = localFont({
  src: [{ path: './fonts/AtkinsonHyperlegibleNext-wght.ttf', weight: '200 800', style: 'normal' }],
  variable: '--font-atkinson',
  display: 'swap',
});

export const metadata = {
  title: 'Covered',
  description: 'Check if your crypto on Solana would still pay a bill if the worst stretch of the past year came back.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <body>
        {/* One light theme: the studio's bone paper. */}
        <ThemeProvider attribute="class" forcedTheme="light" disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
