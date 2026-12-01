/**
 * ConnectedDevicesScreen — the phone's health store (Apple Health or Health
 * Connect) + Garmin / COROS / Polar OAuth.
 *
 * OAuth flow (mobile):
 *  1. Fetch authorize URL from device-oauth edge function
 *  2. Open in system browser via Linking.openURL
 *  3. Provider redirects to runivo://settings/devices?provider=X&code=Y
 *  4. Linking listener catches the URL and calls completeOAuth
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { appAlert } from '@mobile/shared/components/AppAlert';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Heart, Pulse, TrendUp, Brain, DeviceMobile, Check, X, ArrowClockwise } from 'phosphor-react-native';
import { supabase } from '@shared/services/supabase';
import { useTheme, Type, Fonts, Spacing, type AppColors } from '@theme';
import {
  connectHealthStore,
  rememberHealthConnection,
  setHealthStoreConnected,
} from '../../../shared/services/healthService';
import { getOAuthAuthUrl, completeOAuthCallback, disconnectOAuth } from '../services/deviceOAuthService';
import { ScreenHeader } from '@mobile/shared/components/ScreenHeader';
import { FEATURES } from '../../../config/features';
import { PLATFORM } from '../../../config/platform';

// ── Types ──────────────────────────────────────────────────────────────────────

type DeviceKey = 'health_store' | 'garmin' | 'coros' | 'polar';
type ConnectionStatus = 'connected' | 'disconnected' | 'unavailable' | 'loading';

interface DeviceInfo {
  key:            DeviceKey;
  name:           string;
  logo:           string;
  description:    string;
  /** Shown only where the phone has a health store (PLATFORM.hasHealthStore). */
  healthStore?:   boolean;
  oauthProvider?: string;
}

const DEVICES: DeviceInfo[] = [
  {
    key:         'health_store',
    name:        PLATFORM.healthStoreName ?? 'Health',
    logo:        '__heart__',
    description: `Save your Runivo activities to ${PLATFORM.healthStoreName ?? 'your health app'}.`,
    healthStore: true,
  },
  {
    key:           'garmin',
    name:          'Garmin Connect',
    logo:          '__dot_purple__',
    description:   'Import runs with HR, cadence & elevation from Garmin watches.',
    oauthProvider: 'garmin',
  },
  {
    key:           'coros',
    name:          'COROS',
    logo:          '__dot_dark__',
    description:   'Pull training data from COROS PACE, APEX and VERTIX watches.',
    oauthProvider: 'coros',
  },
  {
    key:           'polar',
    name:          'Polar Flow',
    logo:          '__dot_red__',
    description:   'Connect Polar watches for recovery & HRV metrics.',
    oauthProvider: 'polar',
  },
];

/**
 * Only what can be connected on this phone today. Garmin, COROS and Polar need
 * partner keys (FEATURES.WATCH_OAUTH): no "Coming soon" rows (App Review 2.1).
 */
const VISIBLE_DEVICES = DEVICES.filter(d =>
  d.oauthProvider ? FEATURES.WATCH_OAUTH : (!d.healthStore || PLATFORM.hasHealthStore));

// ── Helpers ────────────────────────────────────────────────────────────────────

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Never synced';
  const diff = Date.now() - new Date(iso).getTime();
  const min  = Math.floor(diff / 60000);
  if (min < 1)  return 'Just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24)   return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

async function getConnection(deviceType: string): Promise<{
  status:     'connected' | 'disconnected';
  lastSyncAt: string | null;
}> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { status: 'disconnected', lastSyncAt: null };
  const { data } = await supabase
    .from('device_connections')
    .select('status, last_sync_at')
    .eq('user_id', user.id)
    .eq('device_type', deviceType)
    .single();
  if (!data) return { status: 'disconnected', lastSyncAt: null };
  return { status: data.status as 'connected' | 'disconnected', lastSyncAt: data.last_sync_at ?? null };
}

const HEALTH_NAME = PLATFORM.healthStoreName ?? 'your health app';
const HEALTH_PERMISSION_HINT = PLATFORM.healthStoreKey === 'apple_health'
  ? 'Make sure you allow Runivo in Settings > Privacy > Health.'
  : 'Make sure you allow Runivo in Health Connect.';

// ── DeviceCard component ───────────────────────────────────────────────────────

function DeviceCard({
  device, status, lastSyncAt,
  onConnect, onDisconnect, onSync, busy, C,
}: {
  device:      DeviceInfo;
  status:      ConnectionStatus;
  lastSyncAt:  string | null;
  onConnect:   () => void;
  onDisconnect:() => void;
  /** Only the health store has a manual sync; Garmin and Polar push on their own. */
  onSync?:     () => void;
  busy:        boolean;
  C:           AppColors;
}) {
  const ss = useMemo(() => mkStyles(C), [C]);
  const isConnected   = status === 'connected';
  const isUnavailable = status === 'unavailable';
  const isLoading     = status === 'loading';

  return (
    <View style={[
      ss.card,
      isConnected && ss.cardConnected,
      isUnavailable && ss.cardUnavailable,
    ]}>
      {/* Row 1 — logo + name + pill */}
      <View style={ss.cardHeader}>
        <View style={[ss.logo, isConnected && ss.logoConnected]}>
          {device.logo === '__heart__'       ? <Heart       size={20} color={C.red} weight="light" />
          : device.logo === '__dot_purple__' ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.purple }} />
          : device.logo === '__dot_dark__'   ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#374151' }} />
          : device.logo === '__dot_red__'    ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.red }} />
          : <Text style={ss.logoEmoji}>{device.logo}</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <View style={ss.nameRow}>
            <Text style={ss.deviceName}>{device.name}</Text>
            {isConnected && (
              <View style={[ss.connectedPill, { flexDirection: 'row', alignItems: 'center', gap: 3 }]}>
                <Check size={9} color={C.green} weight="regular" />
                <Text style={ss.connectedPillText}>Connected</Text>
              </View>
            )}
          </View>
          <Text style={ss.deviceDesc}>{device.description}</Text>
        </View>
      </View>

      {/* Row 2 — sync info + buttons */}
      <View style={ss.cardFooter}>
        <View>
          {isLoading ? (
            <ActivityIndicator size="small" color={C.muted} />
          ) : isConnected ? (
            <Text style={ss.syncTime}>{formatSyncTime(lastSyncAt)}</Text>
          ) : isUnavailable ? (
            <Text style={ss.unavailableText}>{device.oauthProvider ? 'Coming soon' : 'Not available on this device'}</Text>
          ) : (
            <Text style={ss.notConnected}>Not connected</Text>
          )}
        </View>

        <View style={ss.btnRow}>
          {isConnected && (
            <>
              {device.healthStore && onSync && (
                <Pressable hitSlop={8}
                  style={ss.iconBtn}
                  onPress={onSync}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Sync ${device.name}`}
                >
                  {busy
                    ? <ActivityIndicator size="small" color={C.muted} />
                    : <ArrowClockwise size={16} color={C.t1} weight="bold" />
                  }
                </Pressable>
              )}
              <Pressable hitSlop={8}
                style={ss.disconnectBtn}
                onPress={onDisconnect}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Disconnect ${device.name}`}
              >
                {busy
                  ? <ActivityIndicator size="small" color={C.red} />
                  : <X size={14} color={C.red} weight="regular" />
                }
              </Pressable>
            </>
          )}
          {!isConnected && !isUnavailable && !isLoading && (
            <Pressable
              style={[ss.connectBtn, busy && ss.connectBtnBusy]}
              onPress={onConnect}
              disabled={busy}
            >
              {busy
                ? <ActivityIndicator size="small" color={C.alwaysLight} />
                : <Text style={ss.connectBtnText}>Connect</Text>
              }
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

// ── Main screen ────────────────────────────────────────────────────────────────

export default function ConnectedDevicesScreen() {
  const C = useTheme();
  const ss = useMemo(() => mkStyles(C), [C]);
  const navigation = useNavigation();

  // Health store (Apple Health / Health Connect)
  const [ahStatus,   setAhStatus]   = useState<ConnectionStatus>('loading');
  const [ahLastSync, setAhLastSync] = useState<string | null>(null);
  const [ahBusy,     setAhBusy]     = useState(false);

  // OAuth devices
  const [oauthStatus,   setOauthStatus]   = useState<Record<string, ConnectionStatus>>({});
  const [oauthLastSync, setOauthLastSync] = useState<Record<string, string | null>>({});
  const [oauthBusy,     setOauthBusy]     = useState<string | null>(null);

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  // Load health store status
  const loadHealthStore = useCallback(async () => {
    if (!PLATFORM.hasHealthStore) {
      setAhStatus('unavailable');
      return;
    }
    const conn = await getConnection(PLATFORM.healthStoreKey);
    void rememberHealthConnection(conn.status === 'connected');
    setAhStatus(conn.status);
    setAhLastSync(conn.lastSyncAt);
  }, []);

  // Load OAuth connections
  const loadOAuthConnections = useCallback(async () => {
    const keys: DeviceKey[] = ['garmin', 'coros', 'polar'];
    const results = await Promise.all(keys.map(k => getConnection(k)));
    const statusMap: Record<string, ConnectionStatus> = {};
    const syncMap:   Record<string, string | null>    = {};
    keys.forEach((k, i) => {
      statusMap[k] = results[i].status;
      syncMap[k]   = results[i].lastSyncAt;
    });
    setOauthStatus(statusMap);
    setOauthLastSync(syncMap);
  }, []);

  useEffect(() => {
    loadHealthStore();
    loadOAuthConnections();
  }, [loadHealthStore, loadOAuthConnections]);

  // Listen for OAuth deep link callback: runivo://settings/devices?provider=X&code=Y
  useEffect(() => {
    const handleUrl = async (event: { url: string }) => {
      const url = event.url;
      if (!url.includes('settings/devices')) return;

      const parsed = new URL(url.replace('runivo://', 'https://runivo.in/'));
      const provider      = parsed.searchParams.get('provider');
      const code          = parsed.searchParams.get('code') ?? undefined;
      const state         = parsed.searchParams.get('state') ?? undefined;
      const oauthToken    = parsed.searchParams.get('oauth_token') ?? undefined;
      const oauthVerifier = parsed.searchParams.get('oauth_verifier') ?? undefined;
      const error         = parsed.searchParams.get('error');

      if (!provider || provider === 'apple_health' || provider === 'health_connect') return;

      if (error) {
        showToast(`Failed to connect ${provider}`);
        return;
      }

      if (code || (oauthToken && oauthVerifier)) {
        setOauthBusy(provider);
        try {
          // `state` is forwarded so the edge function can reject a callback that
          // didn't originate from an authorize request we made (the runivo:// scheme
          // is claimable by other apps).
          await completeOAuthCallback(provider, { code, state, oauth_token: oauthToken, oauth_verifier: oauthVerifier });
          await loadOAuthConnections();
          showToast(`${provider.charAt(0).toUpperCase() + provider.slice(1)} connected!`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Connection failed');
        } finally {
          setOauthBusy(null);
        }
      }
    };

    const sub = Linking.addEventListener('url', handleUrl);
    // Also check initial URL in case app was opened from OAuth redirect
    Linking.getInitialURL().then(url => {
      if (url) handleUrl({ url });
    });
    return () => sub.remove();
  }, [loadOAuthConnections]);

  // ── Health store handlers ───────────────────────────────────────────────────
  const handleAhConnect = async () => {
    setAhBusy(true);
    try {
      if (!(await connectHealthStore())) {
        appAlert(HEALTH_NAME, `Could not connect to ${HEALTH_NAME}. ${HEALTH_PERMISSION_HINT}`);
        return;
      }
      await loadHealthStore();
      showToast(`${HEALTH_NAME} connected!`);
    } catch {
      appAlert(HEALTH_NAME, `Could not connect to ${HEALTH_NAME}. ${HEALTH_PERMISSION_HINT}`);
    } finally {
      setAhBusy(false);
    }
  };

  const handleAhDisconnect = () => {
    appAlert(`Disconnect ${HEALTH_NAME}?`, `Runivo will stop saving your activities to ${HEALTH_NAME}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: async () => {
        setAhBusy(true);
        try {
          await setHealthStoreConnected(false);
          setAhStatus('disconnected');
          setAhLastSync(null);
        } catch {
          showToast('Failed to disconnect');
        } finally {
          setAhBusy(false);
        }
      } },
    ]);
  };

  const handleAhSync = async () => {
    setAhBusy(true);
    try {
      // Runs are saved as they finish; this re-checks permission (it can be taken
      // back in the store's own settings) and refreshes the last-sync time.
      if (!(await connectHealthStore())) {
        appAlert(HEALTH_NAME, `Runivo can't reach ${HEALTH_NAME}. ${HEALTH_PERMISSION_HINT}`);
        return;
      }
      await loadHealthStore();
      showToast(`Synced with ${HEALTH_NAME}`);
    } catch {
      showToast('Sync failed');
    } finally {
      setAhBusy(false);
    }
  };

  // ── OAuth handlers ──────────────────────────────────────────────────────────
  const handleOAuthConnect = async (device: DeviceInfo) => {
    if (!device.oauthProvider) return;
    setOauthBusy(device.key);
    try {
      const authUrl = await getOAuthAuthUrl(device.oauthProvider);
      await Linking.openURL(authUrl);
      // The deep link listener will handle the callback
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to open browser');
      setOauthBusy(null);
    }
  };

  const handleOAuthDisconnect = (device: DeviceInfo) => {
    if (!device.oauthProvider) return;
    appAlert(`Disconnect ${device.name}?`, 'Runivo will stop syncing runs with it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: () => { void doOAuthDisconnect(device); } },
    ]);
  };

  const doOAuthDisconnect = async (device: DeviceInfo) => {
    if (!device.oauthProvider) return;
    setOauthBusy(device.key);
    try {
      await disconnectOAuth(device.oauthProvider);
      await loadOAuthConnections();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to disconnect');
    } finally {
      setOauthBusy(null);
    }
  };

  return (
    <SafeAreaView style={ss.root}>
      {/* Header */}
      <ScreenHeader title="Connected devices" onBack={() => navigation.goBack()} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={ss.scroll}
      >
        {/* Info banner */}
        <View style={ss.banner}>
          <DeviceMobile size={15} color={C.purple} weight="light" style={{ marginTop: 1 }} />
          <Text style={ss.bannerText}>
            {VISIBLE_DEVICES.length === 0
              ? 'There is nothing to connect on this phone yet. Your Runivo activities are kept in Runivo.'
              : FEATURES.WATCH_OAUTH
              ? 'Connect your fitness devices to automatically import runs, heart rate, cadence and HRV. Existing Runivo runs are never duplicated.'
              : `Connect ${HEALTH_NAME} to save your Runivo activities there. Disconnect any time and Runivo stops saving them.`}
          </Text>
        </View>

        {/* Device cards */}
        {VISIBLE_DEVICES.map(device => {
          if (device.key === 'health_store') {
            return (
              <DeviceCard
                key={device.key}
                device={device}
                status={ahStatus}
                lastSyncAt={ahLastSync}
                onConnect={handleAhConnect}
                onDisconnect={handleAhDisconnect}
                onSync={handleAhSync}
                busy={ahBusy}
                C={C}
              />
            );
          }
          return (
            <DeviceCard
              key={device.key}
              device={device}
              status={oauthStatus[device.key] ?? 'disconnected'}
              lastSyncAt={oauthLastSync[device.key] ?? null}
              onConnect={() => handleOAuthConnect(device)}
              onDisconnect={() => handleOAuthDisconnect(device)}
              busy={oauthBusy === device.key}
              C={C}
            />
          );
        })}

        {/* Data types info */}
        <View style={ss.dataCard}>
          <Text style={ss.dataCardTitle}>Data synced from devices</Text>
          {([
            { Icon: Heart,       color: C.red,    label: 'Heart rate',  desc: 'Avg & max HR per run' },
            { Icon: Pulse,       color: C.red,    label: 'Cadence',     desc: 'Steps/min for gait analysis' },
            { Icon: TrendUp,     color: C.red,    label: 'Elevation',   desc: 'Total climb per activity' },
            { Icon: Brain,       color: C.purple, label: 'HRV',         desc: 'Recovery score for AI coach' },
          ] as const).map(({ Icon, color, label, desc }) => (
            <View key={label} style={ss.dataRow}>
              <Icon size={13} color={color} weight="light" />
              <Text style={ss.dataDesc}>
                <Text style={ss.dataLabel}>{label}</Text>{' — '}{desc}
              </Text>
            </View>
          ))}
        </View>

        <Text style={ss.privacyNote}>
          Runivo never shares your health data with third parties.
        </Text>
      </ScrollView>

      {/* Toast */}
      {toast !== null && (
        <View style={ss.toast}>
          <Text style={ss.toastText}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

function mkStyles(C: AppColors) { return StyleSheet.create({
  root:   { flex: 1, backgroundColor: C.bg },
  scroll:   { paddingHorizontal: Spacing.gutter, paddingBottom: 40 },

  banner: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    backgroundColor: C.purpleBg,
    borderWidth: 0.5, borderColor: 'rgba(90,58,138,0.2)',
    borderRadius: 12, padding: 14, marginBottom: 16,
  },
  bannerEmoji: { fontSize: 15, marginTop: 1 },
  bannerText:  { flex: 1, fontFamily: Fonts.regular, fontSize: 12, color: C.purple, lineHeight: 18 },

  card: {
    backgroundColor: C.card, borderRadius: 12,
    borderWidth: 0.5, borderColor: C.border,
    padding: 14, marginBottom: 10,
  },
  cardConnected:   { borderColor: 'rgba(26,107,64,0.3)' },
  cardUnavailable: { opacity: 0.6 },

  cardHeader:   { flexDirection: 'row', gap: 12, marginBottom: 10 },
  logo: {
    width: 40, height: 40, borderRadius: 10,
    backgroundColor: C.bg, borderWidth: 0.5, borderColor: C.border,
    alignItems: 'center', justifyContent: 'center',
  },
  logoConnected:  { backgroundColor: C.greenLo },
  logoEmoji:      { fontSize: 20 },

  nameRow:     { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  deviceName:  { fontFamily: Fonts.medium, fontSize: 13, color: C.black },
  deviceDesc:  { fontFamily: Fonts.regular, fontSize: 11, color: C.muted },

  connectedPill:     { backgroundColor: C.greenLo, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 },
  connectedPillText: { fontFamily: Fonts.medium, fontSize: 11, color: C.green},

  cardFooter:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  syncTime:      { fontFamily: Fonts.regular, fontSize: 11, color: C.green },
  notConnected:  { fontFamily: Fonts.regular, fontSize: 11, color: C.muted },
  unavailableText: { fontFamily: Fonts.regular, fontSize: 11, color: C.muted },

  btnRow:        { flexDirection: 'row', gap: 6 },
  iconBtn: {
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: C.bg, borderWidth: 0.5, borderColor: C.border,
    alignItems: 'center', justifyContent: 'center',
  },
  iconBtnText: { fontFamily: Fonts.regular, fontSize: 16, color: C.t2 },

  disconnectBtn: {
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: C.redLo, borderWidth: 0.5, borderColor: 'rgba(217,53,24,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },
  disconnectBtnText: { fontFamily: Fonts.regular, fontSize: 13, color: C.red },

  connectBtn: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8,
    backgroundColor: C.alwaysDark,
  },
  connectBtnBusy: { backgroundColor: C.border },
  connectBtnText: { fontFamily: Fonts.medium, fontSize: 11, color: C.alwaysLight },

  dataCard: {
    backgroundColor: C.card, borderRadius: 12,
    borderWidth: 0.5, borderColor: C.border,
    padding: 14, marginTop: 4,
  },
  dataCardTitle: {
    ...Type.overline,
    color: C.muted, marginBottom: 8,
  },
  dataRow:   { flexDirection: 'row', gap: 8, marginBottom: 6 },
  dataEmoji: { fontSize: 13 },
  dataLabel: { fontFamily: Fonts.medium, fontSize: 11, color: C.black },
  dataDesc:  { flex: 1, fontFamily: Fonts.regular, fontSize: 11, color: C.t2, lineHeight: 16 },

  privacyNote: {
    fontFamily: Fonts.regular, fontSize: 11,
    color: C.muted, textAlign: 'center', marginTop: 12,
  },

  toast: {
    position: 'absolute', bottom: 40,
    alignSelf: 'center',
    backgroundColor: C.alwaysDark, borderRadius: 20,
    paddingHorizontal: 18, paddingVertical: 8,
  },
  toastText: { fontFamily: Fonts.medium, fontSize: 12, color: C.alwaysLight },
}); }
