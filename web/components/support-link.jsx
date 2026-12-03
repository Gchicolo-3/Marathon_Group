import { SUPPORT_EMAIL, SUPPORT_EMAIL_MARKER } from '../lib/support';

// "Help" / "Contact support" link. A mailto link when
// NEXT_PUBLIC_SUPPORT_EMAIL is set, otherwise the visible marker so the
// missing address is obvious (no made up address is ever shown).
export function SupportLink({ label = 'Contact support', className = 'hover:underline' }) {
  if (SUPPORT_EMAIL) {
    return <a href={`mailto:${SUPPORT_EMAIL}`} className={className}>{label}</a>;
  }
  return (
    <span className="rounded bg-amber-500/15 px-1 text-amber-300" title="Support email not set yet">
      {label}: {SUPPORT_EMAIL_MARKER}
    </span>
  );
}

// The address itself, for sentences like "write to ...".
export function SupportEmail() {
  if (SUPPORT_EMAIL) return <a href={`mailto:${SUPPORT_EMAIL}`} className="underline underline-offset-4">{SUPPORT_EMAIL}</a>;
  return <span className="rounded bg-amber-500/15 px-1 font-semibold text-amber-300">{SUPPORT_EMAIL_MARKER}</span>;
}
