// PaceX chat · plan-change card: what would change in the plan, "Apply" or "Not now", and Undo once applied.
// PaceX only proposes; nothing in the plan moves until the runner taps Apply (planChanges.ts checks every action).
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import type { PlanChange } from '@shared/engine/planChanges';
import { applyChangeToPlan, previewChange, undoChange } from '@features/training/services/planService';
import { useTheme, Fonts, type AppColors } from '@theme';

type State = 'loading' | 'idle' | 'busy' | 'applied' | 'dismissed' | 'undone' | 'error';

export function PlanChangeCard({ change }: { change: PlanChange }) {
  const C = useTheme();
  const s = useMemo(() => styles(C), [C]);
  const [state, setState] = useState<State>('loading');
  const [lines, setLines] = useState<string[]>([]);
  const [recordId, setRecordId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    previewChange(change).then(l => {
      if (!alive) return;
      // Nothing to change: already applied, or the sessions have moved on since PaceX wrote this.
      if (!l) setState('dismissed');
      else { setLines(l); setState('idle'); }
    }).catch(() => { if (alive) setState('dismissed'); });
    return () => { alive = false; };
  }, [change]);

  const apply = async () => {
    setState('busy');
    try {
      const r = await applyChangeToPlan(change, 'coach');
      if (r.status === 'applied') { setLines(r.lines); setRecordId(r.record.id); setState('applied'); }
      else setState('dismissed');
    } catch { setState('error'); }
  };

  const undo = async () => {
    setState('busy');
    try {
      const r = await undoChange(recordId ?? undefined);
      setState(r.status === 'undone' ? 'undone' : 'error');
    } catch { setState('error'); }
  };

  if (state === 'loading' || state === 'dismissed') return null;

  const note =
    state === 'applied' ? 'Done. Your plan is updated.'
    : state === 'undone' ? 'Undone. Your plan is back as it was.'
    : state === 'error' ? 'Couldn’t do that. Check your connection and try again.'
    : null;

  return (
    <View style={s.card} accessibilityLabel={`Plan change: ${change.summary}`}>
      <Text style={s.title}>{change.summary}</Text>
      <View style={s.lines}>
        {lines.map((l, i) => <Text key={i} style={[s.line, state === 'undone' && s.struck]}>{l}</Text>)}
      </View>
      {state === 'idle' || state === 'busy' || state === 'error' ? (
        <View style={s.btnRow}>
          <Pressable style={[s.btn, { flex: 1 }]} onPress={apply} disabled={state === 'busy'} accessibilityRole="button">
            {state === 'busy' ? <ActivityIndicator color={C.alwaysLight} /> : <Text style={s.btnText}>Apply</Text>}
          </Pressable>
          <Pressable style={s.ghost} onPress={() => setState('dismissed')} disabled={state === 'busy'} accessibilityRole="button">
            <Text style={s.ghostText}>Not now</Text>
          </Pressable>
        </View>
      ) : null}
      {state === 'applied' && (
        <Pressable style={s.ghostWide} onPress={undo} accessibilityRole="button" accessibilityLabel="Undo this plan change">
          <Text style={s.ghostText}>Undo</Text>
        </Pressable>
      )}
      {note && <Text style={[s.note, state === 'error' && { color: C.danger }]}>{note}</Text>}
    </View>
  );
}

const styles = (C: AppColors) => StyleSheet.create({
  card:      { backgroundColor: C.card, borderRadius: 22, padding: 14, gap: 10, borderWidth: 1.5, borderColor: C.lavender, marginTop: 8 },
  title:     { fontFamily: Fonts.semiBold, fontSize: 16, color: C.t1 },
  lines:     { gap: 6 },
  line:      { fontFamily: Fonts.regular, fontSize: 14, color: C.t1, lineHeight: 20 },
  struck:    { color: C.t2, textDecorationLine: 'line-through' },
  btnRow:    { flexDirection: 'row', gap: 8 },
  btn:       { height: 44, borderRadius: 22, backgroundColor: C.alwaysDark, alignItems: 'center', justifyContent: 'center' },
  btnText:   { fontFamily: Fonts.medium, fontSize: 15, color: C.alwaysLight },
  ghost:     { height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  ghostWide: { height: 44, borderRadius: 22, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  ghostText: { fontFamily: Fonts.regular, fontSize: 15, color: C.t1 },
  note:      { fontFamily: Fonts.regular, fontSize: 13, color: C.t2 },
});
