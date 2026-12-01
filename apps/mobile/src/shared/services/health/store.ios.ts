/** Apple Health (HealthKit) for iOS. See ./types.ts for the contract. */
import * as HealthKit from '@kingstinct/react-native-healthkit';
import { WorkoutActivityType, WorkoutTypeIdentifier } from '@kingstinct/react-native-healthkit';
import type { ObjectTypeIdentifier, SampleTypeIdentifierWriteable } from '@kingstinct/react-native-healthkit';
import { captureHandledError } from '@shared/services/errorReporting';
import type { HealthRun, HealthStore, HealthWorkout } from './types';

/** HealthKit workout type for a Runivo sport. A ride is not a run (B08). */
function appleWorkoutType(activityType: string | undefined): WorkoutActivityType {
  switch (activityType) {
    case 'walk':  return WorkoutActivityType.walking;
    case 'hike':  return WorkoutActivityType.hiking;
    case 'cycle': return WorkoutActivityType.cycling;
    default:      return WorkoutActivityType.running;
  }
}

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

export const healthStore: HealthStore = {
  connect:  initAppleHealth,
  writeRun: writeRunToAppleHealth,
  readRuns: readAppleHealthWorkouts,
};
