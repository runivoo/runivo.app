import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo/seo';
import { staticPage } from '@/lib/seo/pages';
import { LegalPage } from '@/components/templates/LegalPage';
import { SUPPORT_EMAIL } from '@/lib/config/site';

export const metadata: Metadata = pageMetadata(staticPage('/security'));

export default function SecurityPage() {
  return (
    <LegalPage title="Security and responsible disclosure" updated="1 December 2026">

    <h2>Our commitment</h2>
    <p>
      Runivo keeps runners&apos; routes, locations and accounts safe, and we welcome security researchers who find a weakness and tell us about it first. This page says how to report one and what you can expect. It is also published as a machine-readable file at <a href="/.well-known/security.txt">/.well-known/security.txt</a>.
    </p>

    <h2>How to report</h2>
    <p>
      Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> with the subject &ldquo;Security: &lt;short description&gt;&rdquo;. Please include what you found and its impact, the steps to reproduce it, and the affected page, endpoint or app screen. Tell us how you would like to be named, or that you prefer to stay anonymous. Please do not post the details publicly until we have fixed it.
    </p>

    <h2>What you can expect</h2>
    <ul>
      <li>We reply within 3 working days.</li>
      <li>We tell you how serious we think it is and how long a fix should take, and keep you updated until it ships.</li>
      <li>We credit you here when it is fixed, if you want that.</li>
      <li>We will not take legal action against anyone who follows this policy in good faith.</li>
    </ul>

    <h2>In scope</h2>
    <ul>
      <li>The Runivo website (runivo.in) and its API routes.</li>
      <li>The Runivo mobile apps for iOS and Android.</li>
      <li>The Runivo backend (sign-in, database, file storage and edge functions).</li>
    </ul>

    <h2>Out of scope</h2>
    <ul>
      <li>Testing with accounts that are not yours, or reading other people&apos;s private data. Use two accounts you own.</li>
      <li>Denial-of-service attacks, spam, or anything that degrades the service for other runners.</li>
      <li>Social engineering of our team or users, or physical attacks.</li>
      <li>Services run by others (Apple, Google, Supabase, Vercel and so on). Report those to the owner.</li>
      <li>Reports that only list a missing header or a best-practice with no way to exploit it.</li>
    </ul>

    <h2>How we protect your data</h2>
    <p>
      Data is encrypted in transit and at rest. Every table in our database enforces access rules per account, run distances and territory are recalculated on our servers rather than trusted from the phone, and the session on your phone is stored encrypted. More in our <a href="/privacy">Privacy Policy</a>.
    </p>
    </LegalPage>
  );
}
