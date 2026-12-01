import { Platform } from 'react-native';

/**
 * What this platform offers. Screens read these flags instead of checking
 * Platform.OS to decide a feature, so each decision lives in one place.
 * Platform.OS stays fine for pure layout (keyboard behaviour, paddings).
 */
const IOS = Platform.OS === 'ios';

export const PLATFORM = {
  /** Native Sign in with Apple. Android would need Apple's web OAuth; not offered yet. */
  canSignInWithApple: IOS,
  /** A phone health store Runivo reads and writes. Apple Health on iOS; Health Connect is not wired yet. */
  hasHealthStore: IOS,
  /** The store's name in copy, or null when there is none. */
  healthStoreName: IOS ? 'Apple Health' : null,
} as const;
