import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import localFont from 'next/font/local';
import { ThemeProvider } from './_components/ui/theme-provider.jsx';
import './globals.css';

// Instrument Serif (SIL OFL 1.1, app/fonts/InstrumentSerif-OFL.txt): the home page's display face.
const display = localFont({
  src: [{ path: './fonts/InstrumentSerif-Regular.ttf', weight: '400', style: 'normal' }, { path: './fonts/InstrumentSerif-Italic.ttf', weight: '400', style: 'italic' }],
  variable: '--font-display',
  display: 'swap',
});

export const metadata = {
  title: 'Covered',
  description: 'Check if your crypto on Solana would still pay a bill if the worst stretch of the past year came back.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${display.variable}`} suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
