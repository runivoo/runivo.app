import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Text, View, StyleSheet, Platform, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme, Fonts, type AppColors } from '@theme';
import { PrimaryButton } from '@mobile/shared/components/PrimaryButton';
import { TextButton } from '@mobile/shared/components/TextButton';
import { ModalSheet } from '@mobile/shared/components/ModalSheet';

const SEEN_KEY = 'runivo.keepRunningSeen';

/**
 * Android only, once, before the first run: phone makers' battery savers
 * (Xiaomi, Oppo, Vivo, Realme, OnePlus, Samsung) can stop location mid-run even
 * with the foreground service. This opens the battery settings so the runner can
 * exempt Runivo. No restricted permission: it only opens a settings screen.
 *
 * gate(start) runs `start` straight away on iOS and after the first time; the
 * first time on Android it shows the sheet instead, and the runner starts again.
 */
export function useKeepRunningPrompt() {
  const [visible, setVisible] = useState(false);
  const checked = useRef(Platform.OS !== 'android');

  const gate = useCallback(async (start: () => void) => {
    if (!checked.current) {
      checked.current = true;
      const seen = await AsyncStorage.getItem(SEEN_KEY).catch(() => '1');
      if (!seen) {
        AsyncStorage.setItem(SEEN_KEY, '1').catch(() => {});
        setVisible(true);
        return;
      }
    }
    start();
  }, []);

  return { visible, close: () => setVisible(false), gate };
}

export function KeepRunningSheet({ visible, onClose, onStart }: { visible: boolean; onClose: () => void; onStart: () => void }) {
  const C = useTheme();
  const s = useMemo(() => mkStyles(C), [C]);

  const openBatterySettings = () => {
    onClose();
    Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS').catch(() => Linking.openSettings());
  };

  return (
    <ModalSheet visible={visible} onClose={onClose}>
      <Text style={s.eyebrow}>Before your first run</Text>
      <Text style={s.title}>Keep Runivo running.</Text>
      <Text style={s.sub}>
        Some phones pause apps to save battery, which can cut your run short when the screen is off.
        In battery settings, find Runivo and choose "Unrestricted", "No restrictions" or "Don't optimize".
      </Text>
      <View style={{ marginTop: 20 }}>
        <PrimaryButton label="Open battery settings" onPress={openBatterySettings} variant="dark" fullWidth />
      </View>
      <View style={{ marginTop: 10 }}>
        <TextButton label="Start my run" onPress={() => { onClose(); onStart(); }} />
      </View>
    </ModalSheet>
  );
}

function mkStyles(C: AppColors) {
  return StyleSheet.create({
    eyebrow: { fontFamily: Fonts.medium, fontSize: 11, color: C.red, marginBottom: 8 },
    title:   { fontFamily: Fonts.display, fontSize: 24, color: C.t1, marginBottom: 8 },
    sub:     { fontSize: 13, color: C.t2, lineHeight: 19 },
  });
}
