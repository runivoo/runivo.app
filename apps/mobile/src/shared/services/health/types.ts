/** A finished Runivo activity, as saved to the phone's health store. */
export interface HealthRun {
  startTime:      number;  // unix ms
  endTime:        number;  // unix ms
  distanceMeters: number;
  calories?:      number;
  /** Runivo sport ('run' | 'walk' | 'hike' | 'cycle' | 'treadmill'); absent = run. */
  activityType?:  string;
}

/** A run read back from the health store (onboarding baseline, Settings sync). */
export interface HealthWorkout {
  startTime:      number;
  endTime:        number;
  distanceMeters: number;
  calories?:      number;
  source:         string;
}

/**
 * One phone health store. store.ios.ts is Apple Health, store.android.ts is
 * Health Connect; Metro picks the file for the platform. None of these throw:
 * a refusal or an error reads as false or "nothing".
 */
export interface HealthStore {
  /** Ask for permission (shows the system sheet when needed). True when runs can be saved. */
  connect(): Promise<boolean>;
  writeRun(run: HealthRun): Promise<void>;
  readRuns(days: number): Promise<HealthWorkout[]>;
}
