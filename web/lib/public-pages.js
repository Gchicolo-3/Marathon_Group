// Pages anyone can open without signing in. The header hides the main nav,
// the avatar and Sign out on these so a signed out visitor (or Google's
// consent screen reviewer) does not see the app's menu. Middleware keeps its
// own list of what is open; this one only controls what the header shows.
export const PUBLIC_PAGES = ['/login', '/privacy', '/terms'];

export function isPublicPage(pathname) {
  const p = String(pathname || '').replace(/\/+$/, '') || '/';
  return PUBLIC_PAGES.includes(p);
}
