import { replyDetectionEnabled } from '../../lib/flags';
import { SupportEmail } from '../../components/support-link';

export const metadata = { title: 'Privacy Policy, Marathon Group' };

// Rendered per request so the Gmail permissions described here always match
// the GMAIL_REPLY_DETECTION setting the app is actually running with.
export const dynamic = 'force-dynamic';

const H2 = ({ children }) => <h2 className="pt-2 text-base font-semibold text-foreground">{children}</h2>;

export default function PrivacyPage() {
  const reading = replyDetectionEnabled();
  return (
    <article className="mx-auto max-w-2xl space-y-4 py-6 text-sm leading-relaxed text-muted-foreground">
      <h1 className="text-xl font-semibold text-foreground">Privacy Policy</h1>
      <p>Last updated December 3, 2026.</p>
      <p>
        This dashboard is a private tool built by Chicolo Consultative CoLab for Marathon Group LLC. It helps the account
        owner keep in touch with people already in their own professional network. Only email addresses the owner has
        approved can sign in.
      </p>

      <H2>What we access from Google</H2>
      {reading ? (
        <>
          <p>When you sign in with Google and approve access, the app asks for two Gmail permissions:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Send (gmail.send): used only to send a note you have reviewed and tapped Send on, from your own address.</li>
            <li>
              Read (gmail.readonly): used only to open the threads of notes this app sent, to see whether the person
              replied, and to read your own address. The app does not read, store, or scan the rest of your inbox.
            </li>
          </ul>
        </>
      ) : (
        <>
          <p>When you sign in with Google and approve access, the app asks for:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Your Google account email address (openid and email), to know who signed in and which mailbox sends.</li>
            <li>Send (gmail.send): used only to send a note you have reviewed and tapped Send on, from your own address.</li>
          </ul>
          <p>
            The app does not ask for permission to read your Gmail and cannot see your inbox. When someone replies to a
            note, you mark it as replied in the app yourself.
          </p>
        </>
      )}

      <H2>What we store</H2>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          Your Google sign in: the connected Gmail address and the Google access and refresh tokens, encrypted
          (AES-256-GCM) before they are saved. Your browser keeps a signed sign in cookie with your email address and
          when it expires.
        </li>
        <li>
          The contacts you import: name, email address, company, title, phone, your notes about them, the list or tab
          they came from, how often to reach out, and when the last and next notes are due.
        </li>
        <li>
          Notes: drafts the app writes, your edits and rewrite instructions, and the notes you send (subject, text,
          time sent, and Gmail&apos;s message and thread ids).
        </li>
        <li>
          {reading
            ? 'Replies: the date a person replied to a note and the first 300 characters of that reply.'
            : 'Replies: the date you marked a note as replied. No reply text is stored.'}
        </li>
        <li>Your settings: sign off, schedule, and writing samples you paste in so drafts match your voice.</li>
      </ul>
      <p>
        This data lives in a private database (Neon Postgres) and the app runs on Vercel. If the separate prospecting
        tools are switched on for your account, the company and contact research they produce is stored there too.
      </p>

      <H2>How we use it</H2>
      <p>
        Only to run this tool for you. Note drafts are written with an AI model (Anthropic Claude), which receives what it
        needs to draft one note: the person&apos;s name, title, company, list or tab, your note about them, when you last
        wrote, any rewrite instructions, and your writing samples. If the AI is unavailable, a plain template note is
        used instead and it is still only a draft until you tap Send. We do not sell or share your data, use it for ads,
        or use Google user data to train AI models. Use of information received from Google APIs follows the Google API
        Services User Data Policy, including the Limited Use requirements.
      </p>

      <H2>Your control</H2>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          Disconnect Gmail any time in Settings. That deletes the stored Google tokens right away. You can also revoke
          the app&apos;s access at myaccount.google.com/permissions.
        </li>
        <li>Remove a person from your list on the People page. No more notes are written for them.</li>
        <li>
          To have all of your data deleted (contacts, notes, settings and tokens), email us at <SupportEmail /> and we
          will delete it.
        </li>
      </ul>

      <H2>Contact</H2>
      <p>
        Chicolo Consultative CoLab, Hillsdale, NJ. Privacy questions and deletion requests: <SupportEmail />
      </p>
    </article>
  );
}
