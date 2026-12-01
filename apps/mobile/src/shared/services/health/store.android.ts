/** Health Connect for Android. See ./types.ts for the contract. */
import { Linking } from 'react-native';
import {
  ExerciseType,
  RecordingMethod,
  SdkAvailabilityStatus,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  insertRecords,
  readRecords,
  requestPermission,
} from 'react-native-health-connect';
import type { HealthConnectRecord, Permission } from 'react-native-health-connect';
import { captureHandledError } from '@shared/services/errorReporting';
import type { HealthRun, HealthStore, HealthWorkout } from './types';

// Only what the app uses (Play health permissions policy: request the minimum).
// The same list is declared in app.config.ts android.permissions.
const PERMISSIONS: Permission[] = [
  { accessType: 'read',  recordType: 'ExerciseSession' },
  { accessType: 'read',  recordType: 'Distance' },
  { accessType: 'write', recordType: 'ExerciseSession' },
  { accessType: 'write', recordType: 'Distance' },
  { accessType: 'write', recordType: 'ActiveCaloriesBurned' },
];

const PLAY_STORE_HEALTH_CONNECT = 'market://details?id=com.google.android.apps.healthdata';

/** Health Connect exercise type for a Runivo sport. A ride is not a run (B08). */
function exerciseType(activityType: string | undefined): number {
  switch (activityType) {
    case 'walk':  return ExerciseType.WALKING;
    case 'hike':  return ExerciseType.HIKING;
    case 'cycle': return ExerciseType.BIKING;
    default:      return ExerciseType.RUNNING;
  }
}

const key = (p: { accessType: string; recordType: string }) => `${p.accessType}:${p.recordType}`;

let _ready = false;

async function sdkReady(): Promise<boolean> {
  if (_ready) return true;
  const status = await getSdkStatus();
  if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
    // Android 9–13: Health Connect is an app from Play that is missing or old.
    await Linking.openURL(PLAY_STORE_HEALTH_CONNECT).catch(() => {});
    return false;
  }
  if (status !== SdkAvailabilityStatus.SDK_AVAILABLE) return false;
  _ready = await initialize();
  return _ready;
}

/** The permissions from PERMISSIONS the runner has granted. */
async function granted(): Promise<Set<string>> {
  return new Set((await getGrantedPermissions()).map(p => key(p as Permission)));
}

async function connect(): Promise<boolean> {
  try {
    if (!(await sdkReady())) return false;
    let have = await granted();
    if (PERMISSIONS.some(p => !have.has(key(p)))) {
      await requestPermission(PERMISSIONS);
      have = await granted();
    }
    // Connected when runs can be saved; reading is a bonus the runner may refuse.
    return have.has('write:ExerciseSession');
  } catch (err) {
    captureHandledError(err, { domain: 'health', operation: 'connect-health-connect' });
    return false;
  }
}

/** Writes never prompt: consent was given in Runivo, permission in Health Connect. */
async function writeRun(run: HealthRun): Promise<void> {
  try {
    if (!(await sdkReady())) return;
    const have = await granted();
    if (!have.has('write:ExerciseSession')) return;

    const startTime = new Date(run.startTime).toISOString();
    const endTime   = new Date(run.endTime).toISOString();
    // clientRecordId makes a retried write replace the record instead of duplicating it.
    const metadata = (part: string) => ({
      clientRecordId:  `runivo-${run.startTime}-${part}`,
      recordingMethod: RecordingMethod.RECORDING_METHOD_ACTIVELY_RECORDED,
    });

    const records: HealthConnectRecord[] = [{
      recordType: 'ExerciseSession', startTime, endTime,
      exerciseType: exerciseType(run.activityType), title: 'Runivo',
      metadata: metadata('session'),
    }];
    if (have.has('write:Distance') && run.distanceMeters > 0) {
      records.push({
        recordType: 'Distance', startTime, endTime,
        distance: { value: run.distanceMeters, unit: 'meters' },
        metadata: metadata('distance'),
      });
    }
    // Energy only when it was really estimated from the runner's own weight.
    if (have.has('write:ActiveCaloriesBurned') && run.calories != null && run.calories > 0) {
      records.push({
        recordType: 'ActiveCaloriesBurned', startTime, endTime,
        energy: { value: run.calories, unit: 'kilocalories' },
        metadata: metadata('energy'),
      });
    }
    await insertRecords(records);
  } catch (err) {
    captureHandledError(err, { domain: 'health', operation: 'write-run-to-health-connect' });
  }
}

async function readRuns(days: number): Promise<HealthWorkout[]> {
  try {
    if (!(await connect())) return [];
    const have = await granted();
    if (!have.has('read:ExerciseSession')) return [];

    const timeRangeFilter = {
      operator:  'between' as const,
      startTime: new Date(Date.now() - days * 86_400_000).toISOString(),
      endTime:   new Date().toISOString(),
    };
    const { records: sessions } = await readRecords('ExerciseSession', {
      timeRangeFilter, ascendingOrder: false, pageSize: 200,
    });
    const runs = sessions
      .filter(s => s.exerciseType === ExerciseType.RUNNING || s.exerciseType === ExerciseType.RUNNING_TREADMILL)
      .slice(0, 50);
    if (runs.length === 0) return [];

    // A session carries no distance; it is the Distance records inside it.
    const distances = have.has('read:Distance')
      ? (await readRecords('Distance', { timeRangeFilter, pageSize: 1000 })).records
      : [];

    return runs.map(s => {
      const start = Date.parse(s.startTime);
      const end   = Date.parse(s.endTime);
      const distanceMeters = distances
        .filter(d => Date.parse(d.startTime) >= start && Date.parse(d.endTime) <= end)
        .reduce((sum, d) => sum + d.distance.inMeters, 0);
      return {
        startTime: start,
        endTime:   end,
        distanceMeters,
        source:    s.metadata?.dataOrigin ?? 'Health Connect',
      };
    });
  } catch (err) {
    captureHandledError(err, { domain: 'health', operation: 'read-health-connect-runs' });
    return [];
  }
}

export const healthStore: HealthStore = { connect, writeRun, readRuns };
