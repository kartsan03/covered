import { GeistMono } from 'geist/font/mono';
import localFont from 'next/font/local';
import MotionRoot from './_components/MotionRoot.jsx';
import { ThemeProvider } from './_components/ui/theme-provider.jsx';
import './globals.css';

// Inter (SIL OFL 1.1, app/fonts/Inter-OFL.txt), the variable cut with its optical sizes: the display size for headings,
// the text size for everything else, captions included. Geist Mono sets addresses and hashes.
const sans = localFont({
  src: [{ path: './fonts/InterVariable-latin.woff2', weight: '100 900', style: 'normal' }],
  variable: '--font-inter',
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
        {/* One light theme. */}
        <ThemeProvider attribute="class" forcedTheme="light" disableTransitionOnChange>
          <MotionRoot>{children}</MotionRoot>
        </ThemeProvider>
      </body>
    </html>
  );
}
