// The ONE place the support / privacy contact address is defined. Used by
// the privacy page, the Help link on the login screen and the Contact
// support link in Settings.
//
// George: set NEXT_PUBLIC_SUPPORT_EMAIL in Vercel to an address you
// monitor, then redeploy (NEXT_PUBLIC_ values are baked in at build time).
// Until then every place shows the visible marker below instead of a link.
export const SUPPORT_EMAIL_MARKER = '[GEORGE: fill in support email]';

// process.env.NEXT_PUBLIC_SUPPORT_EMAIL must be written out in full so
// Next.js can inline it into browser code.
const configured = String(process.env.NEXT_PUBLIC_SUPPORT_EMAIL || '').trim().toLowerCase();

// One plain address only. Anything else is treated as not set.
const looksValid = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,63}$/.test(configured) && configured.length <= 254;

export const SUPPORT_EMAIL = looksValid ? configured : null;

// What to show: the address when set, otherwise the marker.
export const SUPPORT_EMAIL_DISPLAY = SUPPORT_EMAIL || SUPPORT_EMAIL_MARKER;
