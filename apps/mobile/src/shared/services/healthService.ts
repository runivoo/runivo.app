/**
 * healthService — saves finished runs to the phone's health store and reads
 * past runs from it: Apple Health on iOS, Health Connect on Android.
 *
 * This file owns the runner's consent (shared by both platforms). The store
 * itself lives in ./health/store.{ios,android}.ts, which Metro picks per
 * platform, so neither platform's SDK is bundled into the other.
 *
 * Usage (once after a run finishes):   await writeRunToHealth(run)
 * Usage (onboarding, Settings sync):   const runs = await readRecentWorkouts(30)
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@shared/services/supabase';
import { PLATFORM } from '../../config/platform';
import { healthStore } from './health/store';
import type { HealthRun, HealthWorkout } from './health/types';

export type { HealthRun, HealthWorkout } from './health/types';

// ── Consent: only write while the store is connected in Runivo (B08) ─────────
// The answer is cached per account so a run that ends offline still follows
// the runner's last choice. The iOS key predates Android and is kept as is.
const connKey = (uid: string) =>
  `${PLATFORM.healthStoreKey === 'apple_health' ? 'runivo.inleHealthConnected' : 'runivo.healthConnectConnected'}.${uid}`;

/** Called by Connected devices whenever the health store connection changes or loads. */
export async function rememberHealthConnection(connected: boolean): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  await AsyncStorage.setItem(connKey(session.user.id), connected ? '1' : '0').catch(() => {});
}

/**
 * Turn saving runs to the health store on or off for this account (Settings →
 * Connected devices, and the onboarding Health step). The phone follows at once;
 * the device_connections row keeps the choice across phones and reinstalls.
 */
export async function setHealthStoreConnected(connected: boolean): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  await rememberHealthConnection(connected);
  const { error } = await supabase.from('device_connections').upsert({
    user_id:      session.user.id,
    device_type:  PLATFORM.healthStoreKey,
    status:       connected ? 'connected' : 'disconnected',
    last_sync_at: connected ? new Date().toISOString() : null,
  }, { onConflict: 'user_id,device_type' });
  if (error) throw new Error(error.message);
}

async function healthWriteAllowed(): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return false;
    const uid = session.user.id;
    const { data, error } = await supabase
      .from('device_connections')
      .select('status')
      .eq('user_id', uid)
      .eq('device_type', PLATFORM.healthStoreKey)
      .maybeSingle();
    if (!error) {
      const on = (data as { status?: string } | null)?.status === 'connected';
      await AsyncStorage.setItem(connKey(uid), on ? '1' : '0').catch(() => {});
      return on;
    }
    return (await AsyncStorage.getItem(connKey(uid))) === '1';
  } catch {
    // Cannot confirm consent offline, so no write is attempted (fails closed).
    return false;
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Ask the store for permission and, when given, record the runner's consent.
 * Returns false when the runner refused or the store is missing.
 */
export async function connectHealthStore(): Promise<boolean> {
  if (!PLATFORM.hasHealthStore || !(await healthStore.connect())) return false;
  await setHealthStoreConnected(true);
  return true;
}

/** Save a finished run to the health store. No-op without consent or permission. */
export async function writeRunToHealth(run: HealthRun): Promise<void> {
  // Treadmill runs are typed in by hand; nothing measured to save.
  if (!PLATFORM.hasHealthStore || run.activityType === 'treadmill') return;
  if (!(await healthWriteAllowed())) return;
  await healthStore.writeRun(run);
}

/** Read recent runs from the health store. [] when unavailable or refused. */
export async function readRecentWorkouts(days = 30): Promise<HealthWorkout[]> {
  return PLATFORM.hasHealthStore ? healthStore.readRuns(days) : [];
}
