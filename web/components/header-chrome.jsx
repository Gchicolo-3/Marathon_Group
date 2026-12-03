'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { MainNav } from './main-nav';
import { HeaderClock } from './header-clock';
import { isPublicPage } from '../lib/public-pages';

// Signed in parts of the header: main nav, clock, avatar, Sign out. Hidden on
// /login, /privacy and /terms.
export function HeaderChrome() {
  const pathname = usePathname();
  const publicPage = isPublicPage(pathname);
  const [initials, setInitials] = useState('');

  // The signed in person's initials, from their email (not a fixed "MS").
  useEffect(() => {
    if (publicPage) return;
    let live = true;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d && d.initials) setInitials(d.initials); })
      .catch(() => {});
    return () => { live = false; };
  }, [publicPage]);

  if (publicPage) return null;
  return (
    <>
      <MainNav />
      <div className="ml-auto flex items-center gap-4">
        <div className="hidden items-center gap-4 md:flex">
          <HeaderClock />
          <div className="flex h-[30px] w-[30px] items-center justify-center rounded-full border border-white/10 bg-[#1A2338] text-[11px] font-semibold text-[#9DB4E8]">
            {initials}
          </div>
        </div>
        <form action="/api/auth/signout" method="post">
          <button
            type="submit"
            title="Sign out"
            className="flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-[7px] text-[13px] font-medium text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </form>
      </div>
    </>
  );
}
