import type { Metadata } from 'next';
import Link from 'next/link';
import { pageMetadata } from '@/lib/seo/seo';
import { staticPage } from '@/lib/seo/pages';
import { LegalPage } from '@/components/templates/LegalPage';
import { SUPPORT_EMAIL } from '@/lib/config/site';

export const metadata: Metadata = pageMetadata(staticPage('/privacy'));

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="1 December 2026">

    <h2>Introduction</h2>
    <p>
      Runivo (&ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;) is a GPS running app with an AI coach and PACE rewards. This policy explains what we collect, why, who receives it, and how you control it. We do not sell your personal data, we do not show ads, and we do not track you across other companies&apos; apps or websites.
    </p>

    <h2>1. What We Collect</h2>

    <h3>Account information</h3>
    <p>
      Your email address and/or phone number, a username, and your name if you sign in with Apple or Google. If you use a password it is stored only as a secure hash. Optional profile details such as a bio, display name, location text and profile photo are stored if you add them.
    </p>

    <h3>Waitlist</h3>
    <p>
      If you join the waitlist on our website we store your email address, the city if you give one, when you signed up, and where you came from (the device type, and the campaign or website that sent you, if any). We use it to email you when Runivo opens and, now and then, with launch news; every broadcast email has an unsubscribe link. Our email provider (Resend) holds the address so it can send these emails. We do not sell or share it. If you later delete a Runivo account that uses the same email address, we remove that address from the waitlist too. To be removed, email us at the address in section 10 and we will delete it; the same goes for any other data you want gone.
    </p>

    <h3>Website visits</h3>
    <p>
      When you visit runivo.in we use PostHog to count visits: the pages you view, the website that sent you, your country and your device type. We do not use advertising cookies. We respect the Do Not Track and Global Privacy Control signals from your browser: if either is on, we do not record your visit. Crash reports from the website go to Sentry with coordinates and tokens removed.
    </p>

    <h3>Partner applications</h3>
    <p>
      If a brand applies at runivo.in/partners we store the company name, the contact person&apos;s name and email, and the website they give, to reply and to decide whether to list them. Email us to have it deleted.
    </p>

    <h3>Precise location (runs)</h3>
    <p>
      While you record a run, Runivo collects your GPS location, including in the background after you lock your screen, so your route, distance and territory are accurate. It only does this during a run that you start. We store your route with the run so you can review it and so territory can be calculated on our servers.
    </p>

    <h3>Approximate location</h3>
    <p>
      We keep an approximate home area (about 1 km) to show runners, clubs and leaderboards near you, and to decide which partner rewards are available in your city. You can set private places and hide your zones from other people&apos;s maps in Settings.
    </p>

    <h3>Health and fitness</h3>
    <p>
      Distance, time, pace, heart rate, cadence, elevation and similar workout metrics from your runs. If you allow it, Runivo reads your past running workouts from Apple Health (iPhone) or Health Connect (Android) to set a starting baseline, and saves completed runs there as workouts. From Health Connect, Runivo reads only exercise sessions and distance, and writes only exercise sessions, distance and active calories. Data from Apple Health and Health Connect is used only to provide these features: it is never sold, never used for advertising, and never shared except with the service providers described in this policy. If you connect Garmin, COROS or Polar, we receive the workouts they share. You may also give your age range, sex, height, weight and running goals to personalise targets. You can withdraw consent for imported health data at any time in Settings, which deletes what we imported.
    </p>

    <h3>Content you create</h3>
    <p>
      Photos (profile, run and shoe photos), posts, comments, club and event text, and club chat messages. This content can be seen by other people according to the settings you choose.
    </p>

    <h3>Device and usage information</h3>
    <p>
      A push notification token for your device, your account ID, and what you do in the app (for example finishing a run or opening a screen), which we use for product analytics. Analytics events are tied to your account ID, not to your name. Crash and performance reports are collected separately and are not linked to your account; coordinates and tokens are removed from them before they are stored.
    </p>

    <h3>Purchases</h3>
    <p>
      Runivo is free and has no in-app purchases at this time. If paid features are offered later, Apple will process the payment and we will receive only your subscription status, never your card or Apple ID details; this policy will be updated before that happens.
    </p>

    <h2>2. How We Use It</h2>
    <p>
      To record runs and claim territory; to calculate PACE, missions, ranks and leaderboards; to show you nearby runners, clubs, events and partner rewards; to send notifications you have enabled; to provide the PaceX AI coach if you turn it on; to keep the service safe (reports, blocking and moderation); to understand which features are used so we can improve them; and to provide customer support.
    </p>

    <h2>3. Who Receives Your Data</h2>
    <p>
      We share data only with the services that help us run Runivo, and only what each needs:
    </p>
    <ul>
      <li><strong>Supabase</strong>: hosts our database, sign-in and file storage (everything above).</li>
      <li><strong>Anthropic</strong>: the PaceX AI coach and Foot scan, only if you agree (see section 4). Our team also uses it to help sort reports of content that other users flagged: only the reported text and the reason go, never who wrote it or who reported it, and a person decides what happens.</li>
      <li><strong>PostHog</strong>: product analytics events tied to your account ID. You can turn this off in Settings.</li>
      <li><strong>Sentry</strong>: crash and performance reports, not linked to your account.</li>
      <li><strong>Expo, Apple and Google (Firebase Cloud Messaging)</strong>: delivering push notifications (your push token).</li>
      <li><strong>Resend</strong>: sending emails: your optional weekly digest, and the waitlist welcome and launch emails (your email address, and the city you gave, if any).</li>
      <li><strong>Vercel</strong>: hosts the Runivo website.</li>
      <li><strong>RevenueCat</strong>: only once paid features exist: it processes your subscription status, using your account ID.</li>
      <li><strong>Twilio</strong>: sending sign-in codes by SMS, if you sign in with a phone number (your phone number).</li>
      <li><strong>Apple and Google</strong>: if you sign in with them. <strong>Garmin, COROS and Polar</strong>: only if you connect them, once those connections are available.</li>
      <li><strong>Map, routing and weather services</strong>: to show maps and plan routes, the map area you view and, for routing and weather, approximate coordinates are sent to CARTO, OpenStreetMap-based routing (routing.openstreetmap.de and OpenRouteService), Open-Meteo. These providers also see your IP address.</li>
      <li><strong>Other Runivo users</strong>: what you choose to share (profile, posts, comments, zones on the map, run stats). Live location sharing is off unless you turn it on, and the safety link is shared only with the people you send it to.</li>
    </ul>
    <p>
      Every service listed above processes your data only on our instructions and is bound to protect it at least as strictly as this policy. We may also disclose data if required by law or to protect people&apos;s safety.
    </p>

    <h2>4. The PaceX AI Coach</h2>
    <p>
      PaceX and Foot scan are optional. They are off until you read a screen that names Anthropic and agree. After you agree, PaceX sends Anthropic, the company that provides the AI model: your runs from the last 90 days (distance, time, pace, heart rate, cadence, elevation and calories), your goal, experience, age range, race and race date, run days, and any niggles or break from running you told us about, your training plan and how much of it you have done, the size and freshness of your zones, your PACE and rank, your shoes, nutrition goals and logs if you added them, imported health data if you turned that on, and anything you type to PaceX. If you use Foot scan, the photo of your foot that you take is sent to work out your arch type. Neither sends your GPS routes, your name or your email. Anthropic uses the data only to produce your reply or read your photo. You can turn PaceX off at any time in Settings under Privacy and data; after that nothing further is sent.
    </p>

    <h2>5. Retention and Deletion</h2>
    <p>
      We keep your data while your account is active. When you delete your account in the app, your profile, runs, zones, posts, files and other account data are deleted immediately, and if you signed in with Apple we also revoke Runivo&apos;s Sign in with Apple access. Copies in our encrypted backups are removed as those backups expire. We also ask PostHog to delete the analytics events recorded under your account ID; if that request fails, email us and we will do it by hand. Messages and content other people have already received from you may remain on their devices.
    </p>

    <h2>6. Your Choices and Rights</h2>
    <p>
      In Settings you can: turn the PaceX AI coach off; turn product analytics off; withdraw consent for imported health data; turn promotional notifications on or off (they are off by default); control who sees your profile and zones; set private places; and report or block anyone. You may also ask to access, correct, export or delete the personal data we hold about you.
    </p>
    <p>
      To exercise any of these rights, contact us at{' '}
      <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      You can delete your account directly in the app: Profile → Settings (gear icon) → Delete account, at the bottom of the screen.
      Without the app, follow the steps on <Link href="/delete-account">runivo.in/delete-account</Link>.
    </p>

    <h2>7. Security</h2>
    <p>
      We use TLS encryption in transit, encryption at rest for our database, and row-level security so accounts can only read data they are allowed to see. No system is perfectly secure, so we also limit what each service receives.
    </p>

    <h2>8. Children&apos;s Privacy</h2>
    <p>
      Runivo is not intended for children under 13 and we do not knowingly collect data from them. If you believe a child has given us personal data, contact us and we will delete it promptly. People aged 13 to 17 start with a profile that only their followers can see, live location sharing turned off, and activities visible to followers only, and they cannot turn those protections off. We do not store anyone&apos;s date of birth, only whether they are 13 or over and whether they are under 18.
    </p>

    <h2>9. Changes to This Policy</h2>
    <p>
      We may update this policy. If a change affects how we use your data in a meaningful way, we will tell you in the app before it takes effect, and we will update the date above.
    </p>

    <h2>10. Contact</h2>
    <p>
      For privacy questions or requests, contact us at{' '}
      <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
    </p>
    </LegalPage>
  );
}
