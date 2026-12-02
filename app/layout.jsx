import localFont from 'next/font/local';
import './globals.css';

const ui = localFont({ src: '../public/fonts/SpaceGrotesk-wght.ttf', weight: '400 500', variable: '--font-ui', display: 'swap' });
const code = localFont({ src: '../public/fonts/SpaceMono-Regular.ttf', weight: '400', variable: '--font-code', display: 'swap' });

export const metadata = {
  title: 'Covered',
  description: 'Check if your crypto on Solana would still pay a bill if the worst stretch of the past year came back.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${ui.variable} ${code.variable}`}>
      <body>{children}</body>
    </html>
  );
}
