// Who may sign in with Google. ALLOWED_EMAILS is a comma separated list set
// in Vercel (Mike's address, George's address). Addresses are compared
// lowercased. With nothing set, nobody can sign in.
export function allowedEmails() {
  return (process.env.ALLOWED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowedEmail(email) {
  if (!email) return false;
  return allowedEmails().includes(String(email).trim().toLowerCase());
}

// The first address on ALLOWED_EMAILS is the owner (Mike). Notes should go
// out from that mailbox. Returns what the UI needs to show
// "Sending from: <address>" and warn when the connected mailbox is someone
// else (for example George connected his own while testing).
export function senderStatus(connectedEmail) {
  const owner = allowedEmails()[0] || null;
  const email = connectedEmail ? String(connectedEmail).trim().toLowerCase() : null;
  return {
    email,
    owner,
    is_owner: !!email && !!owner && email === owner,
  };
}
