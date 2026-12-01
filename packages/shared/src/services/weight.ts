import { getNutritionProfile } from './store';
import { getProfile } from './profile';

/**
 * The runner's weight in kilograms, or undefined when they never gave one.
 *
 * Onboarding stores weight in the profile ("About you"). The nutrition profile only
 * has one if the (parked) nutrition tracker wrote it, so calories used to come out
 * blank for everyone. The nutrition value wins when present (it can be newer); the
 * onboarding value is the fallback. A zero or absurd value counts as "not given".
 */
export async function getWeightKg(): Promise<number | undefined> {
  const ok = (n: number | undefined | null): n is number => typeof n === 'number' && n >= 20 && n <= 500;
  const nutrition = await getNutritionProfile().catch(() => undefined);
  if (ok(nutrition?.weightKg)) return nutrition.weightKg;
  const profile = await getProfile().catch(() => undefined);
  return ok(profile?.weightKg) ? profile.weightKg : undefined;
}
