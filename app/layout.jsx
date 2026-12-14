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

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://covered.cryptobebra.xyz';

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Covered',
  description: 'Check if your crypto on Solana would still pay a bill if the worst stretch of the past year came back.',
  openGraph: {
    title: 'Covered — Know if your crypto pays the bill',
    description: 'Stress-test any Solana wallet against 344 overlapping 21-day windows with CoinGecko prices, then protect the gap with one non-custodial Jupiter swap.',
    url: '/',
    siteName: 'Covered',
    type: 'website',
    images: [{
      url: '/card?c=EUR&b=12&d=2026-12-27&short=4.28&n=66&m=344&drops=4&od=4&ex=1',
      width: 1200,
      height: 630,
      alt: 'Covered — €12 bill stress test on Solana with CoinGecko prices',
    }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Covered — Know if your crypto pays the bill',
    description: 'Stress-test any Solana wallet against the past year with CoinGecko prices, then protect the gap with one non-custodial Jupiter swap.',
    images: ['/card?c=EUR&b=12&d=2026-12-27&short=4.28&n=66&m=344&drops=4&od=4&ex=1'],
  },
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
