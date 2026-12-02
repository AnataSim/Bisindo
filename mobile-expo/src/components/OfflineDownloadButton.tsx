/**
 * Offline Model Download Button — pojok kanan atas toolbar.
 *
 * Downloads assets from the LOCAL Python server (same LAN) for fully-offline
 * edge inference. The Python server exposes:
 *   GET /download/manifest        → list of available files
 *   GET /download/mlp-weights     → bisindo_mlp_weights.json
 *   GET /download/hand-landmarker → hand_landmarker.task
 *
 * Status icon:
 *  ⬇️  = not downloaded yet (tap to open modal)
 *  ⏳  = downloading (pulses)
 *  ✅  = all assets ready — fully offline
 *  ⚠️  = error (tap to retry)
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Circle, Path, Polyline } from 'react-native-svg';
import * as FileSystem from 'expo-file-system';

/* ─── Types ─────────────────────────────────────────────────────────────── */

type DlStatus = 'pending' | 'downloading' | 'done' | 'error';

interface AssetEntry {
  name: string;
  filename: string;
  endpoint: string;
  sizeMB: number;
  status: DlStatus;
  progress: number; // 0–1
  error?: string;
}

/* ─── SVG Icons ─────────────────────────────────────────────────────────── */

const DownloadIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 20,
  color = '#F8FAFC',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 16V4" stroke={color} strokeWidth={2} strokeLinecap="round" />
    <Polyline
      points="8 12 12 16 16 12"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M20 17v1a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const CheckIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 20,
  color = '#4ADE80',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="10" stroke={color} strokeWidth={2} />
    <Polyline
      points="8 12 11 15 16 9"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

/* ─── Helpers ───────────────────────────────────────────────────────────── */

const MODELS_DIR = `${FileSystem.documentDirectory}models/`;

/** Derive HTTP base URL from a ws:// URL, e.g. ws://10.9.53.111:8000/ws/predict → http://10.9.53.111:8000 */
function wsToHttpBase(wsUrl: string): string {
  try {
    let s = wsUrl.trim();
    // Strip ws path
    s = s.replace(/\/ws\/predict\/?$/i, '');
    // Replace protocol
    s = s.replace(/^wss?:\/\//i, 'http://');
    // Ensure http://
    if (!s.startsWith('http')) s = `http://${s}`;
    // Remove trailing slash
    return s.replace(/\/+$/, '');
  } catch {
    return 'http://localhost:8000';
  }
}

/* ─── Component ─────────────────────────────────────────────────────────── */

interface OfflineDownloadButtonProps {
  /** Current WebSocket URL for the Python Bridge server (used to derive download base) */
  wsUrl?: string;
}

export const OfflineDownloadButton: React.FC<OfflineDownloadButtonProps> = ({
  wsUrl = 'ws://localhost:8000/ws/predict',
}) => {
  const [assets, setAssets] = useState<AssetEntry[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => wsToHttpBase(wsUrl));
  const [fetchError, setFetchError] = useState<string | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Sync serverUrl when wsUrl changes
  useEffect(() => {
    setServerUrl(wsToHttpBase(wsUrl));
  }, [wsUrl]);

  /* ── Fetch manifest from Python server ────────────────────────────────── */

  const fetchManifest = useCallback(async () => {
    setFetchError(null);
    try {
      const resp = await fetch(`${serverUrl}/download/manifest`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      // Ensure local dir exists
      await FileSystem.makeDirectoryAsync(MODELS_DIR, { intermediates: true }).catch(() => {});

      const entries: AssetEntry[] = await Promise.all(
        (data.files ?? []).map(async (f: any) => {
          const localPath = MODELS_DIR + f.filename;
          let status: DlStatus = 'pending';
          try {
            const info = await FileSystem.getInfoAsync(localPath);
            if (info.exists && (info as any).size > 100) {
              status = 'done';
            }
          } catch {}
          return {
            name: f.name,
            filename: f.filename,
            endpoint: f.endpoint,
            sizeMB: Math.round((f.size_bytes / 1024 / 1024) * 10) / 10,
            status,
            progress: status === 'done' ? 1 : 0,
          };
        })
      );
      setAssets(entries);
    } catch (e: any) {
      setFetchError(e.message ?? 'Gagal terhubung ke server');
    }
  }, [serverUrl]);

  // Fetch manifest on mount & when modal opens
  useEffect(() => {
    fetchManifest();
  }, [fetchManifest]);

  /* ── Download logic ───────────────────────────────────────────────────── */

  const downloadAsset = useCallback(
    async (idx: number) => {
      setAssets((prev) => {
        const next = [...prev];
        next[idx] = { ...next[idx], status: 'downloading', progress: 0, error: undefined };
        return next;
      });

      const asset = assets[idx];
      const localPath = MODELS_DIR + asset.filename;
      const url = `${serverUrl}${asset.endpoint}`;

      // Simulate progress pulse while downloadAsync runs (no native progress callback)
      const progressTimer = setInterval(() => {
        setAssets((prev) => {
          const next = [...prev];
          const cur = next[idx].progress;
          if (cur < 0.9) next[idx] = { ...next[idx], progress: cur + 0.15 };
          return next;
        });
      }, 400);

      try {
        await FileSystem.makeDirectoryAsync(MODELS_DIR, { intermediates: true }).catch(() => {});

        const result = await FileSystem.downloadAsync(url, localPath);
        clearInterval(progressTimer);
        if (!result || result.status < 200 || result.status >= 300) {
          throw new Error(`HTTP ${result?.status ?? '?'}`);
        }

        setAssets((prev) => {
          const next = [...prev];
          next[idx] = { ...next[idx], status: 'done', progress: 1 };
          return next;
        });
      } catch (e: any) {
        clearInterval(progressTimer);
        setAssets((prev) => {
          const next = [...prev];
          next[idx] = { ...next[idx], status: 'error', error: e.message ?? 'Download gagal' };
          return next;
        });
      }
    },
    [assets, serverUrl]
  );

  const downloadAll = useCallback(async () => {
    for (let i = 0; i < assets.length; i++) {
      if (assets[i].status !== 'done') {
        await downloadAsset(i);
      }
    }
  }, [assets, downloadAsset]);

  /* ── Derived state ────────────────────────────────────────────────────── */

  const allDone = assets.length > 0 && assets.every((a) => a.status === 'done');
  const anyDownloading = assets.some((a) => a.status === 'downloading');
  const anyError = assets.some((a) => a.status === 'error');
  const totalMB = assets.reduce((s, a) => s + a.sizeMB, 0);
  const doneMB = assets.reduce(
    (s, a) => s + (a.status === 'done' ? a.sizeMB : a.sizeMB * a.progress),
    0
  );

  /* ── Pulse animation ──────────────────────────────────────────────────── */

  useEffect(() => {
    if (anyDownloading) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 0.4, duration: 500, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
    pulseAnim.setValue(1);
  }, [anyDownloading, pulseAnim]);

  /* ── Render ───────────────────────────────────────────────────────────── */

  return (
    <>
      {/* Compact toolbar icon */}
      <Animated.View style={{ opacity: pulseAnim }}>
        <TouchableOpacity
          style={[
            styles.iconBtn,
            allDone && styles.iconBtnDone,
            anyError && styles.iconBtnError,
          ]}
          onPress={() => {
            fetchManifest();
            setModalVisible(true);
          }}
          activeOpacity={0.75}
          accessibilityLabel="Download Model Offline"
        >
          {anyDownloading ? (
            <ActivityIndicator size={16} color="#38BDF8" />
          ) : allDone ? (
            <CheckIcon size={20} color="#4ADE80" />
          ) : (
            <DownloadIcon size={20} color={anyError ? '#FBBF24' : '#F8FAFC'} />
          )}
        </TouchableOpacity>
      </Animated.View>

      {/* Detail Modal */}
      <Modal visible={modalVisible} transparent animationType="fade" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.overlay}>
          <View style={styles.card}>
            <Text style={styles.title}>📥 Modul Offline</Text>
            <Text style={styles.subtitle}>
              Download model dari server Python (LAN) agar bisa berjalan tanpa internet.
            </Text>

            {/* Server URL input */}
            <View style={styles.urlRow}>
              <Text style={styles.urlLabel}>Server:</Text>
              <TextInput
                style={styles.urlInput}
                value={serverUrl}
                onChangeText={setServerUrl}
                placeholder="http://192.168.1.10:8000"
                placeholderTextColor="#475569"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity style={styles.urlRefresh} onPress={fetchManifest}>
                <Text style={styles.urlRefreshText}>🔄</Text>
              </TouchableOpacity>
            </View>

            {fetchError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>⚠️ {fetchError}</Text>
                <Text style={styles.errorHint}>
                  Pastikan Python server berjalan{'\n'}(`python server_ws.py`) dan HP terhubung ke WiFi yang sama.
                </Text>
              </View>
            ) : assets.length === 0 ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator size="small" color="#38BDF8" />
                <Text style={styles.emptyText}>Memuat daftar model...</Text>
              </View>
            ) : (
              <>
                {assets.map((a, idx) => (
                  <View key={a.filename} style={styles.assetRow}>
                    <View style={styles.assetHeader}>
                      <Text style={styles.assetName}>{a.name}</Text>
                      <Text style={styles.assetSize}>~{a.sizeMB} MB</Text>
                    </View>

                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${Math.round(a.progress * 100)}%` },
                          a.status === 'done' && styles.fillDone,
                          a.status === 'error' && styles.fillError,
                        ]}
                      />
                    </View>

                    <View style={styles.statusRow}>
                      {a.status === 'done' ? (
                        <Text style={styles.sDone}>✅ Siap offline</Text>
                      ) : a.status === 'downloading' ? (
                        <Text style={styles.sDownloading}>{Math.round(a.progress * 100)}%</Text>
                      ) : a.status === 'error' ? (
                        <TouchableOpacity onPress={() => downloadAsset(idx)}>
                          <Text style={styles.sError}>⚠ {a.error} — tap ulangi</Text>
                        </TouchableOpacity>
                      ) : (
                        <Text style={styles.sPending}>Belum didownload</Text>
                      )}
                    </View>
                  </View>
                ))}

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryText}>
                    {allDone
                      ? '✅ Semua model siap — offline mode aktif!'
                      : `📦 ${doneMB.toFixed(1)} / ${totalMB.toFixed(1)} MB`}
                  </Text>
                </View>
              </>
            )}

            {/* Action buttons */}
            <View style={styles.actions}>
              {!allDone && assets.length > 0 && (
                <TouchableOpacity
                  style={[styles.btn, styles.btnDownload]}
                  onPress={downloadAll}
                  disabled={anyDownloading}
                  activeOpacity={0.75}
                >
                  {anyDownloading ? (
                    <ActivityIndicator size={14} color="#FFF" />
                  ) : (
                    <Text style={styles.btnText}>{anyError ? '🔄 Coba Lagi' : '⬇️ Download Semua'}</Text>
                  )}
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.btn, styles.btnClose]}
                onPress={() => setModalVisible(false)}
                activeOpacity={0.75}
              >
                <Text style={styles.btnText}>Tutup</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
};

/* ─── Styles ────────────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  /* Toolbar button */
  iconBtn: {
    width: 40,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnDone: {
    borderColor: '#22C55E',
    backgroundColor: 'rgba(34, 197, 94, 0.16)',
  },
  iconBtnError: {
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },

  /* Modal */
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#0F172A',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  title: { color: '#F8FAFC', fontSize: 18, fontWeight: '800', marginBottom: 2 },
  subtitle: { color: '#94A3B8', fontSize: 12, lineHeight: 18, marginBottom: 14 },

  /* Server URL */
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 6,
  },
  urlLabel: { color: '#94A3B8', fontSize: 11, fontWeight: '700' },
  urlInput: {
    flex: 1,
    color: '#E2E8F0',
    fontSize: 12,
    backgroundColor: '#1E293B',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  urlRefresh: { padding: 6 },
  urlRefreshText: { fontSize: 16 },

  /* Error / empty */
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    marginBottom: 12,
  },
  errorText: { color: '#FCA5A5', fontSize: 12, fontWeight: '700' },
  errorHint: { color: '#94A3B8', fontSize: 11, marginTop: 4, lineHeight: 16 },
  emptyBox: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 20,
  },
  emptyText: { color: '#94A3B8', fontSize: 12 },

  /* Asset rows */
  assetRow: { marginBottom: 14 },
  assetHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  assetName: { color: '#E2E8F0', fontSize: 13, fontWeight: '700' },
  assetSize: { color: '#64748B', fontSize: 11, fontWeight: '600' },
  progressTrack: {
    height: 6,
    backgroundColor: '#1E293B',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressFill: { height: '100%', backgroundColor: '#38BDF8', borderRadius: 3 },
  fillDone: { backgroundColor: '#22C55E' },
  fillError: { backgroundColor: '#EF4444' },
  statusRow: { alignItems: 'flex-end' },
  sDone: { color: '#4ADE80', fontSize: 11, fontWeight: '800' },
  sDownloading: { color: '#38BDF8', fontSize: 11, fontWeight: '800' },
  sError: { color: '#FBBF24', fontSize: 11, fontWeight: '700' },
  sPending: { color: '#64748B', fontSize: 11, fontWeight: '600' },

  /* Summary */
  summaryRow: { paddingVertical: 8, borderTopWidth: 1, borderColor: '#1E293B', marginTop: 2 },
  summaryText: { color: '#CBD5E1', fontSize: 12, fontWeight: '700', textAlign: 'center' },

  /* Buttons */
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnDownload: { backgroundColor: '#0284C7' },
  btnClose: { backgroundColor: '#1E293B' },
  btnText: { color: '#FFF', fontSize: 13, fontWeight: '800' },
});
