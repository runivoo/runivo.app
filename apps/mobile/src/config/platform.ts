import { Platform } from 'react-native';

/**
 * What this platform offers. Screens read these flags instead of checking
 * Platform.OS to decide a feature, so each decision lives in one place.
 * Platform.OS stays fine for pure layout (keyboard behaviour, paddings).
 */
const IOS = Platform.OS === 'ios';
const ANDROID = Platform.OS === 'android';

export const PLATFORM = {
  /** Native Sign in with Apple. Android would need Apple's web OAuth; not offered yet. */
  canSignInWithApple: IOS,
  /** A phone health store Runivo reads and writes: Apple Health (iOS) or Health Connect (Android). */
  hasHealthStore: IOS || ANDROID,
  /** The store's name in copy, or null when there is none. */
  healthStoreName: IOS ? 'Apple Health' : ANDROID ? 'Health Connect' : null,
  /** The device_connections.device_type that records the runner's consent for that store. */
  healthStoreKey: IOS ? 'apple_health' : 'health_connect',
} as const;
