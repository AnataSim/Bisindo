/**
 * Right-aligned vertical text Telemetry HUD positioned cleanly above the bottom
 * translation sheet (never obstructing the top ROI camera area).
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TelemetryMetrics } from '../types/bisindo';

interface TelemetryHUDProps {
  metrics: TelemetryMetrics;
}

export const TelemetryHUD: React.FC<TelemetryHUDProps> = ({ metrics }) => {
  const fpsOk = metrics.fps >= 24;
  const latOk = metrics.latencyMs > 0 && metrics.latencyMs < 50;
  const confPct = Math.round(metrics.confidence * 100);

  return (
    <View style={styles.container} pointerEvents="none">
      <View style={styles.lineRow}>
        <Text style={styles.label}>FPS</Text>
        <Text style={[styles.value, fpsOk ? styles.okText : styles.warnText]}>
          {metrics.fps.toFixed(1)}
        </Text>
      </View>

      <View style={styles.lineRow}>
        <Text style={styles.label}>LATENSI</Text>
        <Text style={[styles.value, latOk ? styles.okText : styles.warnText]}>
          {metrics.latencyMs.toFixed(1)} ms
        </Text>
      </View>

      <View style={styles.lineRow}>
        <Text style={styles.label}>CONFIDENCE</Text>
        <Text style={[styles.value, confPct >= 75 ? styles.cyanText : styles.mutedText]}>
          {confPct}%
        </Text>
      </View>

      <View style={styles.lineRow}>
        <Text style={styles.label}>TANGAN</Text>
        <Text style={styles.valueNeutral}>{metrics.handsDetected}/2</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'flex-end',
    backgroundColor: 'rgba(9, 13, 22, 0.56)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 3,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 7,
  },
  label: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  value: {
    fontSize: 12,
    fontWeight: '900',
    minWidth: 46,
    textAlign: 'right',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  valueNeutral: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '800',
    minWidth: 46,
    textAlign: 'right',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  okText: {
    color: '#4ADE80',
  },
  warnText: {
    color: '#FBBF24',
  },
  cyanText: {
    color: '#38BDF8',
  },
  mutedText: {
    color: '#E2E8F0',
  },
});
