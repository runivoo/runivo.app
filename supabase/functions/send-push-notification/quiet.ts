// Quiet hours for the social pushes. Pure, so vitest covers it.
//
// Reminders, nudges and campaigns already respect quiet hours inside the database
// (queue_notification). Kudos, comments, follows and the like are written straight to the
// inbox, so they used to buzz at 3 am. The row is still saved (the runner sees it when
// they open the app); only the push is held back.

/** Types written straight to the inbox that must not wake someone up. Cheers are for a run in progress, and
 *  zone attacks have their own switch, so they are not here. */
export const QUIET_SOCIAL_TYPES = new Set([
  'kudos', 'comment', 'follow', 'club_join', 'challenge', 'club_invite', 'referral', 'system', 'event_reminder',
]);

/** Same rule as public.in_quiet_hours: equal start and end means never quiet; a window may wrap midnight. */
export function inQuietHours(hour: number, start: number, end: number): boolean {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/** The hour (0-23) on the runner's clock, from their saved timezone (UTC when it is missing or unknown). */
export function localHour(timezone: string | null | undefined, now: Date): number {
  try {
    const h = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: timezone || 'UTC' }).format(now);
    const n = parseInt(h, 10);
    return Number.isFinite(n) ? n % 24 : now.getUTCHours();
  } catch {
    return now.getUTCHours();
  }
}

/** True when this push should wait because the runner is asleep. */
export function shouldHoldPush(
  type: string,
  profile: { timezone?: string | null; quiet_start?: number | null; quiet_end?: number | null } | null,
  now: Date,
): boolean {
  if (!QUIET_SOCIAL_TYPES.has(type) || !profile) return false;
  const start = profile.quiet_start ?? 22;
  const end = profile.quiet_end ?? 7;
  return inQuietHours(localHour(profile.timezone, now), start, end);
}
