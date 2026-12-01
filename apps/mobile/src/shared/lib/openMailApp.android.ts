import { startActivityAsync } from 'expo-intent-launcher';

const FLAG_ACTIVITY_NEW_TASK = 0x10000000;

/** Open the runner's default email app at its inbox (Gmail, Outlook, ...). */
export async function openMailApp(): Promise<void> {
  await startActivityAsync('android.intent.action.MAIN', {
    category: 'android.intent.category.APP_EMAIL',
    flags:    FLAG_ACTIVITY_NEW_TASK,
  }).catch(() => {});
}
