/**
 * healthService — writes completed runs to Apple Health and reads past
 * workouts from it (iOS only; PLATFORM.hasHealthStore).
 *
 * @kingstinct/react-native-healthkit is a real, installed dependency (see the
 * plugin entry and Info.plist strings in app.config.ts). Its non-iOS build is a
 * safe no-op module, so it is imported statically. Android has no health store
 * yet: Health Connect will be added here, behind the same two public functions.
 *
 * Usage (call once after a run finishes):
 *   await writeRunToHealth({ startTime, endTime, distanceMeters, calories })
 *
 * Usage (call once after auth to read past workouts):
 *   const workouts = await readRecentWorkouts(30)
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@shared/services/supabase';
import * as HealthKit from '@kingstinct/react-native-healthkit';
import { WorkoutActivityType, WorkoutTypeIdentifier } from '@kingstinct/react-native-healthkit';
import type { ObjectTypeIdentifier, SampleTypeIdentifierWriteable } from '@kingstinct/react-native-healthkit';
import { captureHandledError } from '@shared/services/errorReporting';
import { PLATFORM } from '../../config/platform';

export interface HealthRun {
  startTime:      number;  // unix ms
  endTime:        number;  // unix ms
  distanceMeters: number;
  calories?:      number;
  /** Runivo sport ('run' | 'walk' | 'hike' | 'cycle' | 'treadmill'); absent = run. */
  activityType?:  string;
}

/** HealthKit workout type for a Runivo sport. A ride is not a run (B08). */
export function appleWorkoutType(activityType: string | undefined): WorkoutActivityType {
  switch (activityType) {
    case 'walk':  return WorkoutActivityType.walking;
    case 'hike':  return WorkoutActivityType.hiking;
    case 'cycle': return WorkoutActivityType.cycling;
    default:      return WorkoutActivityType.running;
  }
}


// ── Consent: only write while Apple Health is connected in Runivo (B08) ───────
// "Disconnect" in Connected devices used to change a database row only; every
// finished activity was still written to Health. The answer is cached per
// account so a run that ends offline still follows the runner's last choice.
const connKey = (uid: string) => `runivo.inleHealthConnected.${uid}`;

/** Called by Connected devices whenever the Apple Health connection changes or loads. */
export async function rememberHealthConnection(connected: boolean): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  await AsyncStorage.setItem(connKey(session.user.id), connected ? '1' : '0').catch(() => {});
}

/**
 * Turn saving runs to Apple Health on or off for this account (Settings →
 * Connected devices, and the onboarding Health step). The phone follows at once;
 * the device_connections row keeps the choice across phones and reinstalls.
 */
export async function setAppleHealthConnected(connected: boolean): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  await rememberHealthConnection(connected);
  const { error } = await supabase.from('device_connections').upsert({
    user_id:      session.user.id,
    device_type:  'apple_health',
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
      .eq('device_type', 'apple_health')
      .maybeSingle();
    if (!error) {
      const on = (data as { status?: string } | null)?.status === 'connected';
      await AsyncStorage.setItem(connKey(uid), on ? '1' : '0').catch(() => {});
      return on;
    }
    return (await AsyncStorage.getItem(connKey(uid))) === '1';
  } catch {
    // Cannot confirm consent offline, so no Health write is attempted (fails closed).
    return false;
  }
}

export interface HealthWorkout {
  startTime:      number;
  endTime:        number;
  distanceMeters: number;
  calories?:      number;
  source:         string;
}

// ── iOS — HealthKit ───────────────────────────────────────────────────────────
// Was previously wired against `react-native-health`, a package that was never
// actually installed — every call silently no-op'd behind a try/catch on the
// dynamic import, despite the permission prompt and Connected Devices UI both
// implying this worked. `@kingstinct/react-native-healthkit` is the real,
// installed, already-configured (app.config.ts plugin + Info.plist strings)
// package; this now actually calls it.

// Only what the app uses (App Store 5.1.3 / 5.1.1(iii): don't request data types
// you don't need). Reads: queryWorkoutSamples is the only query. Writes: a run
// is saved as one workout sample that carries its own distance and energy
// totals, so the separate quantity types were never needed.
const HEALTH_READ: ObjectTypeIdentifier[] = [WorkoutTypeIdentifier];
const HEALTH_SHARE: SampleTypeIdentifierWriteable[] = [WorkoutTypeIdentifier];

let _appleHealthReady = false;

async function initAppleHealth(): Promise<boolean> {
  if (_appleHealthReady) return true;
  try {
    if (!HealthKit.isHealthDataAvailable()) return false;
    const granted = await HealthKit.requestAuthorization({
      // HealthKit never reveals per-type read grants once the sheet is
      // dismissed (same opacity the old callback-based API had) — a `true`
      // here means the permission sheet completed, not that every type
      // was individually granted.
      toRead:  HEALTH_READ,
      toShare: HEALTH_SHARE,
    });
    _appleHealthReady = granted;
    return granted;
  } catch (err) {
    captureHandledError(err, { domain: 'health', operation: 'init-apple-health' });
    return false;
  }
}

async function writeRunToAppleHealth(run: HealthRun): Promise<void> {
  const ok = await initAppleHealth();
  if (!ok) return;

  try {
    // saveWorkoutSample's `totals` are always meters/kilocalories natively
    // (confirmed against the package's iOS Swift source) — no unit field to
    // set, unlike react-native-health's distanceUnit option. The old dead
    // code divided by 1000 assuming km; that conversion no longer applies.
    await HealthKit.saveWorkoutSample(
      appleWorkoutType(run.activityType),
      [],
      new Date(run.startTime),
      new Date(run.endTime),
      // Energy only when it was really estimated from the runner's own weight; a 0 or a
      // default-weight guess in someone's Health data is worse than nothing.
      { distance: run.distanceMeters, ...(run.calories != null && { energyBurned: run.calories }) },
    );
  } catch (err) {
    captureHandledError(err, { domain: 'health', operation: 'write-run-to-apple-health' });
  }
}

async function readAppleHealthWorkouts(days: number): Promise<HealthWorkout[]> {
  const ok = await initAppleHealth();
  if (!ok) return [];

  try {
    const workouts = await HealthKit.queryWorkoutSamples({
      filter: {
        workoutActivityType: WorkoutActivityType.running,
        date: { startDate: new Date(Date.now() - days * 86_400_000), endDate: new Date() },
      },
      limit: 50,
      ascending: false,
    });
    return workouts.map(w => ({
      startTime:      w.startDate.getTime(),
      endTime:        w.endDate.getTime(),
      // Already meters/kcal — same units saveWorkoutSample writes, no conversion.
      distanceMeters: w.totalDistance?.quantity ?? 0,
      calories:       w.totalEnergyBurned?.quantity,
      source:         w.sourceRevision?.source?.name ?? 'Apple Health',
    }));
  } catch (err) {
    captureHandledError(err, { domain: 'health', operation: 'read-apple-health-workouts' });
    return [];
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Write a completed run to the platform health store.
 * Silent no-op if the SDK is not installed or permission is denied.
 */
export async function writeRunToHealth(run: HealthRun): Promise<void> {
  // Treadmill runs are typed in by hand; nothing measured to save.
  if (!PLATFORM.hasHealthStore || run.activityType === 'treadmill') return;
  if (!(await healthWriteAllowed())) return;
  await writeRunToAppleHealth(run);
}

/**
 * Read recent workouts from the platform health store.
 * Returns [] if the SDK is unavailable or permission is denied.
 */
export async function readRecentWorkouts(days = 30): Promise<HealthWorkout[]> {
  return PLATFORM.hasHealthStore ? readAppleHealthWorkouts(days) : [];
}
