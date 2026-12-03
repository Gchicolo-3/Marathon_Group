import Link from 'next/link';
import { HeaderChrome } from '../components/header-chrome';
// Fonts are self hosted from the @fontsource packages (SIL Open Font License
// 1.1) instead of the Google Fonts loader, so the build never downloads
// fonts from Google. Same faces and weights as before: IBM Plex Sans
// 400 to 700 and IBM Plex Mono 400 and 500, latin subset. The --font-sans
// and --font-mono variables Tailwind reads are set in globals.css.
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './globals.css';

export const metadata = {
  title: 'Marathon Group CRM',
  description: 'Pipeline CRM for Marathon Group LLC',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b sm:gap-10 border-white/[0.07] bg-[#0B1120]/85 px-6 backdrop-blur-xl lg:px-10">
          <Link href="/keep-warm" className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-gradient-to-br from-[#2E63E8] to-[#5B8CFF] text-[15px] font-bold text-white">
              M
            </div>
            <div className="hidden flex-col leading-none sm:flex">
              <span className="text-sm font-semibold tracking-[0.01em]">Marathon Group</span>
              <span className="mt-[3px] font-mono text-[9.5px] tracking-[0.22em] text-[#5F6B85]">
                CRM
              </span>
            </div>
          </Link>
          <HeaderChrome />
        </header>
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
