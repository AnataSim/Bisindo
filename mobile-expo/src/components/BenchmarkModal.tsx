/**
 * Academic Testing & Benchmark Recorder Modal
 * Supports 5-respondent evaluation across lighting (Terang/Standar/Redup)
 * and background (Polos/Ramai) conditions, computing FPS, latency stats, and
 * stability logs exportable to CSV or JSON.
 */

import React, { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type {
  BackgroundCondition,
  BenchmarkSessionSummary,
  EdgeMode,
  LightingCondition,
} from '../types/bisindo';

export interface ActiveBenchmarkDraft {
  respondentName: string;
  lighting: LightingCondition;
  background: BackgroundCondition;
  notes: string;
}

interface BenchmarkModalProps {
  visible: boolean;
  isRecording: boolean;
  activeMode: EdgeMode;
  liveStats: {
    durationSec: number;
    totalFrames: number;
    avgFps: number;
    avgLatencyMs: number;
    committedCount: number;
  };
  sessions: BenchmarkSessionSummary[];
  draft: ActiveBenchmarkDraft;
  onChangeDraft: (next: ActiveBenchmarkDraft) => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onClearSessions: () => void;
  onClose: () => void;
}

const RESPONDENT_PRESETS = ['Responden 1', 'Responden 2', 'Responden 3', 'Responden 4', 'Responden 5'];
const LIGHTING_OPTIONS: LightingCondition[] = ['Terang', 'Standar', 'Redup'];
const BACKGROUND_OPTIONS: BackgroundCondition[] = ['Polos', 'Ramai'];

function sessionsToCsv(sessions: BenchmarkSessionSummary[]): string {
  const header = [
    'id',
    'respondent_name',
    'lighting',
    'background',
    'mode',
    'started_at',
    'ended_at',
    'duration_sec',
    'total_frames',
    'avg_fps',
    'avg_latency_ms',
    'min_latency_ms',
    'max_latency_ms',
    'p95_latency_ms',
    'committed_count',
    'stability_rate_pct',
    'committed_labels',
    'notes',
  ].join(',');

  const escapeCsv = (val: string | number): string => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = sessions.map((s) =>
    [
      s.id,
      s.respondentName,
      s.lighting,
      s.background,
      s.mode,
      s.startedAtIso,
      s.endedAtIso,
      s.durationSec.toFixed(2),
      s.totalFrames,
      s.avgFps.toFixed(2),
      s.avgLatencyMs.toFixed(2),
      s.minLatencyMs.toFixed(2),
      s.maxLatencyMs.toFixed(2),
      s.p95LatencyMs.toFixed(2),
      s.committedCount,
      s.stabilityRatePct.toFixed(2),
      s.committedLabels.join(' | '),
      s.notes ?? '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  return [header, ...rows].join('\n');
}

export const BenchmarkModal: React.FC<BenchmarkModalProps> = ({
  visible,
  isRecording,
  activeMode,
  liveStats,
  sessions,
  draft,
  onChangeDraft,
  onStartRecording,
  onStopRecording,
  onClearSessions,
  onClose,
}) => {
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const exportFile = async (format: 'csv' | 'json') => {
    if (sessions.length === 0) {
      Alert.alert('Belum Ada Sesi', 'Rekam minimal 1 sesi uji sebelum mengekspor laporan.');
      return;
    }

    try {
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      const fileName = `bisindo_benchmark_${ts}.${format}`;
      const mimeType = format === 'csv' ? 'text/csv' : 'application/json';
      const content =
        format === 'csv'
          ? sessionsToCsv(sessions)
          : JSON.stringify(sessions, null, 2);

      const file = new File(Paths.cache, fileName);
      file.create({ overwrite: true });
      await file.write(content);

      setExportStatus(`Tersimpan: ${fileName}`);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType,
          dialogTitle: `Bagikan Laporan Benchmark (${format.toUpperCase()})`,
        });
      } else {
        Alert.alert('Ekspor Berhasil', `File disimpan di ${file.uri}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengekspor file';
      Alert.alert('Ekspor Gagal', msg);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.title}>Rekam Benchmark Akademik</Text>
              <Text style={styles.subtitle}>
                Mode aktif: {activeMode === 'edge' ? 'EDGE OFFLINE' : 'PYTHON WS'}
              </Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>Tutup</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {/* Respondent Configuration */}
            <Text style={styles.sectionLabel}>NAMA RESPONDEN</Text>
            <View style={styles.chipsRow}>
              {RESPONDENT_PRESETS.map((preset) => (
                <TouchableOpacity
                  key={preset}
                  style={[
                    styles.chip,
                    draft.respondentName === preset && styles.chipActive,
                  ]}
                  onPress={() => onChangeDraft({ ...draft, respondentName: preset })}
                  disabled={isRecording}
                >
                  <Text
                    style={[
                      styles.chipText,
                      draft.respondentName === preset && styles.chipTextActive,
                    ]}
                  >
                    {preset.replace('Responden ', 'R')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.input}
              value={draft.respondentName}
              onChangeText={(text) => onChangeDraft({ ...draft, respondentName: text })}
              placeholder="Contoh: Responden 1 - Andi"
              placeholderTextColor="#64748B"
              editable={!isRecording}
            />

            <Text style={styles.sectionLabel}>KONDISI PENCAHAYAAN</Text>
            <View style={styles.chipsRow}>
              {LIGHTING_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt}
                  style={[styles.chip, draft.lighting === opt && styles.chipActive]}
                  onPress={() => onChangeDraft({ ...draft, lighting: opt })}
                  disabled={isRecording}
                >
                  <Text
                    style={[
                      styles.chipText,
                      draft.lighting === opt && styles.chipTextActive,
                    ]}
                  >
                    {opt}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.sectionLabel}>LATAR BELAKANG</Text>
            <View style={styles.chipsRow}>
              {BACKGROUND_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt}
                  style={[styles.chip, draft.background === opt && styles.chipActive]}
                  onPress={() => onChangeDraft({ ...draft, background: opt })}
                  disabled={isRecording}
                >
                  <Text
                    style={[
                      styles.chipText,
                      draft.background === opt && styles.chipTextActive,
                    ]}
                  >
                    {opt}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.sectionLabel}>CATATAN PENGUJIAN (OPSIONAL)</Text>
            <TextInput
              style={styles.input}
              value={draft.notes}
              onChangeText={(text) => onChangeDraft({ ...draft, notes: text })}
              placeholder="Jarak ~1.0m, 10 kata sapaan..."
              placeholderTextColor="#64748B"
              editable={!isRecording}
            />

            {/* Record Control + Live Metrics */}
            {isRecording ? (
              <View style={styles.recordingBox}>
                <Text style={styles.recordingTitle}>
                  SEDANG MEREKAM ({liveStats.durationSec.toFixed(1)}s)
                </Text>
                <Text style={styles.recordingMeta}>
                  Frame: {liveStats.totalFrames} | Avg FPS: {liveStats.avgFps.toFixed(1)} | Avg
                  Lat: {liveStats.avgLatencyMs.toFixed(1)} ms | Stabil: {liveStats.committedCount}
                </Text>
                <Text style={styles.recordingHint}>
                  Tutup modal ini sementara responden memeragakan isyarat, lalu buka kembali
                  untuk berhenti.
                </Text>
                <TouchableOpacity style={styles.stopBtn} onPress={onStopRecording}>
                  <Text style={styles.recordBtnText}>Stop & Simpan Sesi</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.startBtn} onPress={onStartRecording}>
                <Text style={styles.recordBtnText}>Mulai Rekam Sesi Uji</Text>
              </TouchableOpacity>
            )}

            {/* Export Controls */}
            <View style={styles.exportHeader}>
              <Text style={styles.sectionLabel}>
                RIWAYAT SESI ({sessions.length})
              </Text>
              {sessions.length > 0 ? (
                <TouchableOpacity onPress={onClearSessions}>
                  <Text style={styles.clearLink}>Hapus Riwayat</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.exportRow}>
              <TouchableOpacity style={styles.exportBtn} onPress={() => exportFile('csv')}>
                <Text style={styles.exportBtnText}>Ekspor CSV</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.exportBtn} onPress={() => exportFile('json')}>
                <Text style={styles.exportBtnText}>Ekspor JSON</Text>
              </TouchableOpacity>
            </View>
            {exportStatus ? <Text style={styles.exportStatus}>{exportStatus}</Text> : null}

            {/* Recorded Sessions Summary Cards */}
            {sessions.map((item) => (
              <View key={item.id} style={styles.sessionCard}>
                <View style={styles.sessionTop}>
                  <Text style={styles.sessionName}>{item.respondentName}</Text>
                  <Text style={styles.sessionMode}>
                    {item.mode.toUpperCase()} • {item.lighting}/{item.background}
                  </Text>
                </View>
                <Text style={styles.sessionStats}>
                  FPS: {item.avgFps.toFixed(1)} | Lat Avg/Min/Max: {item.avgLatencyMs.toFixed(1)}
                  /{item.minLatencyMs.toFixed(1)}/{item.maxLatencyMs.toFixed(1)} ms
                </Text>
                <Text style={styles.sessionStats}>
                  Frame: {item.totalFrames} | Commit: {item.committedCount} | Stabilitas:{' '}
                  {item.stabilityRatePct.toFixed(1)}%
                </Text>
                {item.committedLabels.length > 0 ? (
                  <Text style={styles.sessionLabels} numberOfLines={2}>
                    Isyarat: {item.committedLabels.join(', ')}
                  </Text>
                ) : null}
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#0F172A',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '88%',
    borderTopWidth: 1,
    borderColor: '#1E293B',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: '#1E293B',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '900',
  },
  subtitle: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  closeBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  closeBtnText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  body: {
    padding: 18,
    gap: 10,
    paddingBottom: 34,
  },
  sectionLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 4,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  chip: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#334155',
  },
  chipActive: {
    backgroundColor: '#0284C7',
    borderColor: '#38BDF8',
  },
  chipText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  input: {
    backgroundColor: '#020617',
    color: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    fontSize: 13,
  },
  startBtn: {
    backgroundColor: '#16A34A',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  stopBtn: {
    backgroundColor: '#DC2626',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  recordBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  recordingBox: {
    backgroundColor: 'rgba(220, 38, 38, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.5)',
    borderRadius: 14,
    padding: 12,
    gap: 6,
    marginTop: 4,
  },
  recordingTitle: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '900',
  },
  recordingMeta: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  recordingHint: {
    color: '#CBD5E1',
    fontSize: 11,
    lineHeight: 16,
  },
  exportHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  clearLink: {
    color: '#F87171',
    fontSize: 12,
    fontWeight: '700',
  },
  exportRow: {
    flexDirection: 'row',
    gap: 10,
  },
  exportBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  exportBtnText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '800',
  },
  exportStatus: {
    color: '#4ADE80',
    fontSize: 11,
    fontWeight: '700',
  },
  sessionCard: {
    backgroundColor: '#020617',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 4,
  },
  sessionTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sessionName: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
  },
  sessionMode: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
  },
  sessionStats: {
    color: '#CBD5E1',
    fontSize: 11,
  },
  sessionLabels: {
    color: '#4ADE80',
    fontSize: 11,
    fontWeight: '600',
  },
});
