// Two letter initials for the header avatar, from an email address.
// mike.sullivan@x.com -> MS, msullivan@x.com -> MS, mike@x.com -> MI.
// Pure and ASCII only so it can be unit tested without Next.
function initialsFromEmail(email) {
  const local = String(email || '').split('@')[0].toLowerCase();
  const letters = (s) => s.replace(/[^a-z]/g, '');
  const parts = local.split(/[._\-+]+/).map(letters).filter(Boolean);
  let out = '';
  if (parts.length >= 2) out = parts[0][0] + parts[1][0];
  else if (parts.length === 1) out = parts[0].slice(0, 2);
  return out ? out.toUpperCase() : '?';
}

module.exports = { initialsFromEmail };
