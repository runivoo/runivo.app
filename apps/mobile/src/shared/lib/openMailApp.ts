import { Linking } from 'react-native';

/** Open the phone's mail app at its inbox (iOS Mail). Android: openMailApp.android.ts. */
export async function openMailApp(): Promise<void> {
  await Linking.openURL('message://').catch(() => {});
}
