import { useEffect, useState } from 'react';
import { weeklyTargetFor, type WeeklyTarget } from '@shared/engine/weeklyTarget';
import { getCachedPlan, fetchActivePlan, localToday } from '../services/planService';

/**
 * This week's distance target: the training plan's week while a plan is running
 * (so it moves when the runner eases a week or rests), the runner's own goal
 * otherwise. Re-reads when `refreshKey` changes.
 */
export function useWeeklyTarget(ownGoalKm: number, refreshKey: unknown = 0): WeeklyTarget {
  const [target, setTarget] = useState<WeeklyTarget>({ km: ownGoalKm, fromPlan: false, ownKm: ownGoalKm });
  useEffect(() => {
    let alive = true;
    const today = localToday();
    const apply = (plan: Awaited<ReturnType<typeof getCachedPlan>>) => { if (alive) setTarget(weeklyTargetFor(ownGoalKm, plan?.plan, today)); };
    apply(null);
    getCachedPlan().then(apply).catch(() => {});
    fetchActivePlan().then(apply).catch(() => {});
    return () => { alive = false; };
  }, [ownGoalKm, refreshKey]);
  return target;
}
