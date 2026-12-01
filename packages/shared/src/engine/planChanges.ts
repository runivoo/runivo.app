/**
 * Changes to a training plan that the runner approves: from PaceX ("make my
 * week easier"), or from the "ill or injured" button.
 *
 * The plan engine stays in charge. PaceX never edits the plan: it can only ask
 * for one of four named actions, this module checks every one against the
 * plan as it is today, and the runner sees exactly what would change before
 * anything is saved. Each applied change leaves a record that can be undone.
 *
 *   ease_week     the next 7 days of sessions become easy and shorter
 *   rest_days     no running for N days (1 to 14), then 7 easy days
 *   skip_session  one planned session is dropped
 *   move_session  one planned session moves to another day of its week
 *
 * Race day, finished sessions and the past are never touched.
 */
import {
  addDays, allSessions, easeNextDays, moveSession, setStatus, type Session, type TrainingPlanV2,
} from './training';

export type PlanAction =
  | { type: 'ease_week' }
  | { type: 'rest_days'; days: number }
  | { type: 'skip_session'; sessionId: string }
  | { type: 'move_session'; sessionId: string; toDate: string };

export interface PlanChange {
  /** One line the runner reads: "Ease this week", "Rest for 3 days". */
  summary: string;
  actions: PlanAction[];
}

export const MAX_ACTIONS = 4;
export const MAX_REST_DAYS = 14;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

/** Checks the shape of one action; whether it fits the plan is checked later. */
function parseAction(raw: unknown): PlanAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  switch (r.type) {
    case 'ease_week':
      return { type: 'ease_week' };
    case 'rest_days': {
      const n = typeof r.days === 'number' ? r.days : Number(r.days);
      return Number.isInteger(n) && n >= 1 && n <= MAX_REST_DAYS ? { type: 'rest_days', days: n } : null;
    }
    case 'skip_session': {
      const id = str(r.sessionId, 80);
      return id ? { type: 'skip_session', sessionId: id } : null;
    }
    case 'move_session': {
      const id = str(r.sessionId, 80);
      const to = typeof r.toDate === 'string' && ISO.test(r.toDate) && !Number.isNaN(Date.parse(r.toDate)) ? r.toDate : null;
      return id && to ? { type: 'move_session', sessionId: id, toDate: to } : null;
    }
    default:
      return null;
  }
}

/** The JSON inside a <plan_change> block, or null when it is malformed or empty. */
export function parsePlanChange(json: string): PlanChange | null {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { /* Model output that is not JSON is dropped. */ return null; }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.actions)) return null;
  const actions = r.actions.slice(0, MAX_ACTIONS).map(parseAction).filter((a): a is PlanAction => !!a);
  if (actions.length === 0) return null;
  return { summary: str(r.summary, 80) ?? 'Change my plan', actions };
}

// ── Applying ─────────────────────────────────────────────────────────────────

function replaceSessions(p: TrainingPlanV2, fn: (s: Session) => Session): TrainingPlanV2 {
  return { ...p, weeks: p.weeks.map(w => ({ ...w, sessions: w.sessions.map(fn) })) };
}

/** Ease `days` days from `from`, leaving sessions that were already eased as they are (easing twice would shrink them twice). */
function easeFrom(p: TrainingPlanV2, from: string, days: number): TrainingPlanV2 {
  const before = new Map(allSessions(p).map(s => [s.id, s]));
  const eased = easeNextDays(p, from, days);
  return replaceSessions(eased, s => (before.get(s.id)?.eased ? before.get(s.id)! : s));
}

function restFor(p: TrainingPlanV2, days: number, today: string): TrainingPlanV2 {
  const last = addDays(today, days - 1);
  const rested = replaceSessions(p, s =>
    s.status === 'planned' && s.kind !== 'race' && s.date >= today && s.date <= last ? { ...s, status: 'skipped' } : s);
  return easeFrom(rested, addDays(last, 1), 7);
}

function skipOne(p: TrainingPlanV2, id: string, today: string): TrainingPlanV2 {
  const s = allSessions(p).find(x => x.id === id);
  if (!s || s.status !== 'planned' || s.kind === 'race' || s.date < today) return p;
  return setStatus(p, id, 'skipped');
}

function moveOne(p: TrainingPlanV2, id: string, toDate: string, today: string): TrainingPlanV2 {
  const s = allSessions(p).find(x => x.id === id);
  if (!s || s.status !== 'planned' || s.kind === 'race' || s.date < today || toDate < today) return p;
  // moveSession swaps with whatever is on that day; only swap with a session still to do.
  const other = allSessions(p).find(x => x.date === toDate && x.id !== id);
  if (other && other.status !== 'planned') return p;
  return moveSession(p, id, toDate);
}

/** The plan after the change, or the same plan when nothing in it fits. */
export function applyPlanChange(plan: TrainingPlanV2, change: PlanChange, today: string): TrainingPlanV2 {
  let p = plan;
  for (const a of change.actions) {
    if (a.type === 'ease_week') p = easeFrom(p, today, 7);
    else if (a.type === 'rest_days') p = restFor(p, Math.min(MAX_REST_DAYS, Math.max(1, a.days)), today);
    else if (a.type === 'skip_session') p = skipOne(p, a.sessionId, today);
    else p = moveOne(p, a.sessionId, a.toDate, today);
  }
  return p;
}

// ── Showing it ───────────────────────────────────────────────────────────────

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Tue 2 Dec", from a YYYY-MM-DD date. Same in every locale on purpose: the card must read the same everywhere. */
export function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return `${WEEKDAYS[(d.getUTCDay() + 6) % 7]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** What identifies a session's state, for comparing before and after. */
const stateOf = (s: Session) => `${s.date}|${s.status}|${s.kind}|${s.distanceKm}|${s.eased ? 1 : 0}`;

export interface TouchedSession { before: Session; after: Session }

/** The sessions whose date, status, type or distance differ between two plans. */
export function touchedSessions(before: TrainingPlanV2, after: TrainingPlanV2): TouchedSession[] {
  const was = new Map(allSessions(before).map(s => [s.id, s]));
  const out: TouchedSession[] = [];
  for (const s of allSessions(after)) {
    const b = was.get(s.id);
    if (b && stateOf(b) !== stateOf(s)) out.push({ before: b, after: s });
  }
  return out.sort((a, b) => a.before.date.localeCompare(b.before.date));
}

const km1 = (n: number) => `${Math.round(n * 10) / 10} km`;

/** One plain line per changed session: "Tue 2 Dec · Tempo 8 km → rest day". */
export function describeTouched(t: TouchedSession): string {
  const from = `${dayLabel(t.before.date)} · ${t.before.title.replace(/\s*\d+(\.\d+)?\s*km$/i, '')} ${km1(t.before.distanceKm)}`;
  if (t.after.status === 'skipped') return `${from} → rest day`;
  if (t.after.date !== t.before.date) return `${from} → ${dayLabel(t.after.date)}`;
  return `${from} → ${t.after.title.replace(/\s*\d+(\.\d+)?\s*km$/i, '')} ${km1(t.after.distanceKm)}`;
}

export interface PlanChangePreview {
  plan: TrainingPlanV2;
  touched: TouchedSession[];
  lines: string[];
}

/** What the change would do to this plan today. Null when it would do nothing (stale, already applied, or invalid). */
export function previewPlanChange(plan: TrainingPlanV2, change: PlanChange, today: string): PlanChangePreview | null {
  const next = applyPlanChange(plan, change, today);
  const touched = touchedSessions(plan, next);
  if (touched.length === 0) return null;
  return { plan: next, touched, lines: touched.map(describeTouched) };
}

// ── Undo ─────────────────────────────────────────────────────────────────────

export interface PlanChangeRecord {
  id: string;
  /** ISO timestamp. */
  at: string;
  summary: string;
  source: 'coach' | 'manual';
  touched: TouchedSession[];
}

/**
 * Put back the sessions this change touched. A session the runner has changed
 * since (ticked, moved again) is left as it is, so undo never wipes out a run.
 */
export function undoPlanChange(plan: TrainingPlanV2, rec: PlanChangeRecord): { plan: TrainingPlanV2; restored: number; kept: number } {
  const now = new Map(allSessions(plan).map(s => [s.id, s]));
  const back = new Map<string, Session>();
  let kept = 0;
  for (const t of rec.touched) {
    const cur = now.get(t.after.id);
    if (cur && stateOf(cur) === stateOf(t.after)) back.set(t.before.id, t.before);
    else kept += 1;
  }
  if (back.size === 0) return { plan, restored: 0, kept };
  return { plan: replaceSessions(plan, s => back.get(s.id) ?? s), restored: back.size, kept };
}
