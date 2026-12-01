import type { Metadata } from 'next';
import Link from 'next/link';
import { pageMetadata } from '@/lib/seo/seo';
import { staticPage } from '@/lib/seo/pages';
import { LegalPage } from '@/components/templates/LegalPage';
import { SUPPORT_EMAIL } from '@/lib/config/site';

export const metadata: Metadata = pageMetadata(staticPage('/delete-account'));

// The page the app stores link to for account deletion (Google Play requires one).
// Keep it in step with section 5 (Retention and Deletion) of /privacy.
export default function DeleteAccountPage() {
  const mail = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Delete my Runivo account')}`;
  return (
    <LegalPage title="Delete your Runivo account" updated="1 December 2026">
      <p>
        You can delete your Runivo account and its data at any time, in the app or by email. Deleting cannot be undone.
      </p>

      <h2>In the app</h2>
      <ol>
        <li>Open Runivo and go to <strong>Profile</strong>.</li>
        <li>Tap the gear icon to open <strong>Settings</strong>.</li>
        <li>Scroll to the bottom, tap <strong>Delete account</strong> and confirm.</li>
      </ol>

      <h2>By email</h2>
      <p>
        No longer have the app? Email <a href={mail}>{SUPPORT_EMAIL}</a> from the email address on your account, or tell us
        the phone number you signed in with, with the subject &ldquo;Delete my Runivo account&rdquo;. We delete the account
        within 7 days and reply to confirm.
      </p>

      <h2>What is deleted</h2>
      <ul>
        <li>Your profile, username and photo</li>
        <li>Your runs, routes and GPS points</li>
        <li>Your zones and PACE balance</li>
        <li>Your posts, comments, club messages and uploaded photos</li>
        <li>Your training plan and PaceX conversations</li>
        <li>Product analytics recorded under your account (we ask PostHog to delete them)</li>
      </ul>
      <p>
        Deleting in the app happens straight away. If you signed in with Apple, we also revoke Runivo&rsquo;s Sign in with Apple access.
      </p>

      <h2>What may remain for a while</h2>
      <p>
        Copies in our encrypted backups are removed as those backups expire. Messages that other people already received from
        you may stay on their phones. See the <Link href="/privacy">Privacy Policy</Link> for details.
      </p>
    </LegalPage>
  );
}
