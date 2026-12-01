import type { HealthStore } from './types';

/**
 * Platforms without a health store (web). iOS and Android resolve
 * store.ios.ts and store.android.ts instead; this file also gives
 * TypeScript the module's shape.
 */
export const healthStore: HealthStore = {
  connect:  async () => false,
  writeRun: async () => {},
  readRuns: async () => [],
};
