import { describe, it, expect } from 'vitest';
import { addDays, allSessions, buildPlan, mondayOf, setStatus, type TrainingPlanV2 } from './training';
import {
  applyPlanChange, dayLabel, previewPlanChange, parsePlanChange, touchedSessions, undoPlanChange,
  type PlanChange, type PlanChangeRecord,
} from './planChanges';
import { parseCoachReply } from './coachSession';
import { planWeekKm, weeklyTargetFor } from './weeklyTarget';

const BUILT = '2026-11-12'; // a Thursday: the plan starts on the Monday after, 2026-11-16
const TODAY = '2026-11-18'; // a Wednesday of week 1
const plan = (): TrainingPlanV2 => {
  const p = buildPlan({ race: '10k', raceDate: '2027-02-14', fiveKSec: 25 * 60, runDays: [1, 3, 6], longRunDay: 6, today: BUILT });
  if ('error' in p) throw new Error(p.error);
  return p as TrainingPlanV2;
};
const upcoming = (p: TrainingPlanV2, n = 3) => allSessions(p).filter(s => s.status === 'planned' && s.date >= TODAY).slice(0, n);

describe('parsePlanChange', () => {
  it('reads a valid change', () => {
    const c = parsePlanChange('{"summary":"Rest for 3 days","actions":[{"type":"rest_days","days":3},{"type":"ease_week"}]}');
    expect(c?.summary).toBe('Rest for 3 days');
    expect(c?.actions).toEqual([{ type: 'rest_days', days: 3 }, { type: 'ease_week' }]);
  });
  it('drops anything malformed or empty', () => {
    for (const bad of [
      'not json', '{}', '{"actions":[]}', '{"actions":"ease_week"}',
      '{"actions":[{"type":"delete_plan"}]}',
      '{"actions":[{"type":"rest_days","days":0}]}', '{"actions":[{"type":"rest_days","days":99}]}',
      '{"actions":[{"type":"rest_days","days":1.5}]}',
      '{"actions":[{"type":"skip_session"}]}',
      '{"actions":[{"type":"move_session","sessionId":"a","toDate":"tomorrow"}]}',
    ]) expect(parsePlanChange(bad)).toBeNull();
  });
  it('keeps the good actions and ignores the bad ones, at most four', () => {
    const c = parsePlanChange(JSON.stringify({ summary: 's', actions: [
      { type: 'nope' }, { type: 'ease_week' }, { type: 'ease_week' }, { type: 'ease_week' }, { type: 'ease_week' }, { type: 'ease_week' },
    ] }));
    expect(c?.actions.length).toBe(3); // 4 taken from the front, 1 of them invalid
  });
  it('comes out of a coach reply, and the block never shows in the text', () => {
    const r = parseCoachReply('Take it easy this week.\n<plan_change>{"summary":"Ease this week","actions":[{"type":"ease_week"}]}</plan_change>');
    expect(r.text).toBe('Take it easy this week.');
    expect(r.change?.actions).toEqual([{ type: 'ease_week' }]);
    const bad = parseCoachReply('Hi <plan_change>garbage</plan_change>');
    expect(bad.change).toBeNull();
    expect(bad.text).toBe('Hi');
  });
});

describe('applyPlanChange', () => {
  it('eases the next 7 days once, not twice', () => {
    const p = plan();
    const change: PlanChange = { summary: 'Ease', actions: [{ type: 'ease_week' }] };
    const once = applyPlanChange(p, change, TODAY);
    const twice = applyPlanChange(once, change, TODAY);
    expect(upcoming(once).every(s => s.eased)).toBe(true);
    expect(allSessions(twice).map(s => s.distanceKm)).toEqual(allSessions(once).map(s => s.distanceKm));
    expect(previewPlanChange(once, change, TODAY)).toBeNull(); // already applied: nothing to show
  });

  it('rests for N days, then eases the week after', () => {
    const p = plan();
    const next = applyPlanChange(p, { summary: 'Rest', actions: [{ type: 'rest_days', days: 3 }] }, TODAY);
    const before = allSessions(p).filter(s => s.date >= TODAY && s.date <= addDays(TODAY, 2));
    for (const b of before) expect(allSessions(next).find(s => s.id === b.id)?.status).toBe('skipped');
    const after = allSessions(next).filter(s => s.date >= addDays(TODAY, 3) && s.date <= addDays(TODAY, 9) && s.status === 'planned');
    expect(after.length).toBeGreaterThan(0);
    expect(after.every(s => s.eased)).toBe(true);
  });

  it('skips one session, but never a race, a finished session or a past one', () => {
    const p = plan();
    const [a] = upcoming(p, 1);
    const skipped = applyPlanChange(p, { summary: 's', actions: [{ type: 'skip_session', sessionId: a!.id }] }, TODAY);
    expect(allSessions(skipped).find(s => s.id === a!.id)?.status).toBe('skipped');

    const race = allSessions(p).find(s => s.kind === 'race')!;
    expect(applyPlanChange(p, { summary: 's', actions: [{ type: 'skip_session', sessionId: race.id }] }, TODAY)).toEqual(p);

    const done = setStatus(p, a!.id, 'done', 'run-1');
    expect(applyPlanChange(done, { summary: 's', actions: [{ type: 'skip_session', sessionId: a!.id }] }, TODAY)).toEqual(done);

    expect(applyPlanChange(p, { summary: 's', actions: [{ type: 'skip_session', sessionId: 'no-such-id' }] }, TODAY)).toEqual(p);
  });

  it('moves a session within its week and leaves a finished session alone', () => {
    const p = plan();
    const s = upcoming(p, 1)[0]!;
    const monday = mondayOf(s.date);
    const free = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(monday, i)).find(d => d > TODAY && !allSessions(p).some(x => x.date === d))!;
    const moved = applyPlanChange(p, { summary: 'm', actions: [{ type: 'move_session', sessionId: s.id, toDate: free }] }, TODAY);
    expect(allSessions(moved).find(x => x.id === s.id)?.date).toBe(free);

    // Another week is refused.
    expect(applyPlanChange(p, { summary: 'm', actions: [{ type: 'move_session', sessionId: s.id, toDate: addDays(monday, 8) }] }, TODAY)).toEqual(p);
    // The past is refused.
    expect(applyPlanChange(p, { summary: 'm', actions: [{ type: 'move_session', sessionId: s.id, toDate: addDays(TODAY, -1) }] }, TODAY)).toEqual(p);
    // A day with a finished session is refused.
    const other = upcoming(p, 3).find(x => x.id !== s.id && mondayOf(x.date) === monday);
    if (other) {
      const withDone = setStatus(p, other.id, 'done', 'r');
      expect(applyPlanChange(withDone, { summary: 'm', actions: [{ type: 'move_session', sessionId: s.id, toDate: other.date }] }, TODAY)).toEqual(withDone);
    }
  });
});

describe('preview and describe', () => {
  it('gives one plain line per changed session', () => {
    const p = plan();
    const pv = previewPlanChange(p, { summary: 'Rest', actions: [{ type: 'rest_days', days: 7 }] }, TODAY)!;
    expect(pv.lines.length).toBe(pv.touched.length);
    expect(pv.lines.some(l => l.endsWith('→ rest day'))).toBe(true);
    for (const l of pv.lines) expect(l).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2} · /);
  });
  it('shows nothing for a change that does nothing', () => {
    expect(previewPlanChange(plan(), { summary: 's', actions: [{ type: 'skip_session', sessionId: 'x' }] }, TODAY)).toBeNull();
  });
  it('labels dates the same way everywhere', () => {
    expect(dayLabel('2026-12-02')).toBe('Wed 2 Dec');
    expect(dayLabel('2027-01-01')).toBe('Fri 1 Jan');
  });
});

describe('undoPlanChange', () => {
  const record = (before: TrainingPlanV2, after: TrainingPlanV2): PlanChangeRecord =>
    ({ id: 'r1', at: '2026-11-12T10:00:00Z', summary: 's', source: 'coach', touched: touchedSessions(before, after) });

  it('puts the plan back as it was', () => {
    const p = plan();
    const after = applyPlanChange(p, { summary: 'Rest', actions: [{ type: 'rest_days', days: 3 }] }, TODAY);
    const undone = undoPlanChange(after, record(p, after));
    expect(undone.plan).toEqual(p);
    expect(undone.kept).toBe(0);
  });

  it('leaves alone a session the runner changed after the change', () => {
    const p = plan();
    const after = applyPlanChange(p, { summary: 'Rest', actions: [{ type: 'rest_days', days: 3 }] }, TODAY);
    const rec = record(p, after);
    const first = rec.touched[0]!.after;
    const ranIt = setStatus(after, first.id, 'done', 'run-9'); // they ran it anyway
    const undone = undoPlanChange(ranIt, rec);
    expect(allSessions(undone.plan).find(s => s.id === first.id)?.status).toBe('done');
    expect(undone.kept).toBe(1);
    expect(undone.restored).toBe(rec.touched.length - 1);
  });

  it('does nothing when nothing can be restored', () => {
    const p = plan();
    const after = applyPlanChange(p, { summary: 'e', actions: [{ type: 'ease_week' }] }, TODAY);
    const undone = undoPlanChange(p, record(p, after)); // the plan is not in the changed state
    expect(undone.restored).toBe(0);
    expect(undone.plan).toBe(p);
  });
});

describe('weeklyTargetFor', () => {
  it('follows the plan while one is running', () => {
    const p = plan();
    const t = weeklyTargetFor(20, p, TODAY);
    expect(t.fromPlan).toBe(true);
    expect(t.km).toBe(Math.round(planWeekKm(p, TODAY)!));
    expect(t.ownKm).toBe(20);
  });
  it('moves with an eased week or a rest', () => {
    const p = plan();
    const rested = applyPlanChange(p, { summary: 'Rest', actions: [{ type: 'rest_days', days: 7 }] }, TODAY);
    expect(planWeekKm(rested, TODAY)!).toBeLessThan(planWeekKm(p, TODAY)!);
  });
  it('uses the runner’s own goal without a plan or after the race', () => {
    expect(weeklyTargetFor(20, null, TODAY)).toEqual({ km: 20, fromPlan: false, ownKm: 20 });
    expect(weeklyTargetFor(20, plan(), '2027-03-01').fromPlan).toBe(false);
    expect(weeklyTargetFor(20, plan(), '2026-01-01').fromPlan).toBe(false); // before the plan starts
  });
});
