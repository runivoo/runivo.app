/**
 * The distance a runner is aiming for this week.
 *
 * Two numbers used to live side by side and could disagree: the weekly goal
 * (a setting) and what the training plan asks for this week. While a plan is
 * running, the plan wins, because the plan changes when the runner eases a
 * week or rests, and the goal bar should move with it. Without a plan (or
 * after the race) the runner's own goal is used.
 */
import { weekOf, type TrainingPlanV2 } from './training';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Planned distance of the plan's current week, not counting skipped sessions. Null outside the plan. */
export function planWeekKm(plan: TrainingPlanV2 | null | undefined, today: string): number | null {
  if (!plan || today > plan.raceDate) return null;
  const week = weekOf(plan, today);
  if (!week) return null;
  const km = week.sessions.filter(s => s.status !== 'skipped').reduce((t, s) => t + s.distanceKm, 0);
  return round1(km);
}

export interface WeeklyTarget {
  km: number;
  /** True when the number comes from the training plan, not the runner's own goal. */
  fromPlan: boolean;
  /** The runner's own goal, kept so it comes back after the plan ends. */
  ownKm: number;
}

export function weeklyTargetFor(ownGoalKm: number, plan: TrainingPlanV2 | null | undefined, today: string): WeeklyTarget {
  const fromPlanKm = planWeekKm(plan, today);
  if (fromPlanKm != null && fromPlanKm > 0) return { km: Math.round(fromPlanKm), fromPlan: true, ownKm: ownGoalKm };
  return { km: ownGoalKm, fromPlan: false, ownKm: ownGoalKm };
}
