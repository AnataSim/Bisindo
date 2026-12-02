/**
 * Bottom translation sheet displaying live gesture prediction, confidence bar,
 * accumulated sentence builder with inline Space/Backspace icon buttons on the right,
 * and Clear / Speak actions.
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BackspaceIcon, SpacebarIcon } from './Icons';

interface TranslationBarProps {
  stableLabel: string | null;
  rawLabel: string | null;
  confidence: number;
  voteCount: number;
  windowSize: number;
  sentence: string;
  autoSpeak: boolean;
  onAddSpace: () => void;
  onBackspace: () => void;
  onClear: () => void;
  onSpeak: () => void;
}

export const TranslationBar: React.FC<TranslationBarProps> = ({
  stableLabel,
  rawLabel,
  confidence,
  voteCount,
  windowSize,
  sentence,
  autoSpeak,
  onAddSpace,
  onBackspace,
  onClear,
  onSpeak,
}) => {
  const confPct = Math.min(100, Math.max(0, Math.round(confidence * 100)));
  const displayLabel = stableLabel ?? (rawLabel ? `~ ${rawLabel}` : 'Menunggu isyarat...');
  const isCommitted = stableLabel !== null;

  return (
    <View style={styles.container}>
      {/* Live Prediction + Confidence */}
      <View style={styles.liveRow}>
        <View style={styles.liveLabelWrap}>
          <Text style={styles.sectionHint}>
            {isCommitted
              ? `TERSTABILKAN (${voteCount}/${windowSize} frame)`
              : `DETEKSI LANGSUNG (${voteCount}/${windowSize} frame)`}
          </Text>
          <Text
            style={[
              styles.liveLabel,
              isCommitted ? styles.liveCommitted : styles.livePending,
            ]}
            numberOfLines={1}
          >
            {displayLabel}
          </Text>
        </View>
        <View style={styles.confBadge}>
          <Text style={styles.confValue}>{confPct}%</Text>
        </View>
      </View>

      {/* Confidence Meter with 75% threshold marker */}
      <View style={styles.meterTrack}>
        <View
          style={[
            styles.meterFill,
            {
              width: `${confPct}%`,
              backgroundColor: confPct >= 75 ? '#22C55E' : '#38BDF8',
            },
          ]}
        />
        <View style={styles.thresholdMarker} />
      </View>

      {/* Accumulated Sentence Builder with inline Space & Backspace icons on right */}
      <View style={styles.sentenceBox}>
        <View style={styles.sentenceContent}>
          <Text style={styles.sentenceCaption}>KALIMAT TERJEMAHAN</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.sentenceScroll}
          >
            <Text style={styles.sentenceText}>
              {sentence.length > 0 ? sentence : 'Gerakkan tangan di dalam kotak ROI...'}
            </Text>
          </ScrollView>
        </View>

        <View style={styles.inlineBtns}>
          <TouchableOpacity
            style={styles.inlineIconBtn}
            onPress={onAddSpace}
            activeOpacity={0.75}
            accessibilityLabel="Spasi"
          >
            <SpacebarIcon size={18} color="#E2E8F0" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.inlineIconBtn}
            onPress={onBackspace}
            activeOpacity={0.75}
            accessibilityLabel="Hapus"
          >
            <BackspaceIcon size={18} color="#FCA5A5" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Quick Action Buttons */}
      <View style={styles.actionsRow}>
        <TouchableOpacity style={styles.actionBtn} onPress={onClear} activeOpacity={0.75}>
          <Text style={styles.actionText}>Bersihkan</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.speakBtn, autoSpeak && styles.speakBtnAuto]}
          onPress={onSpeak}
          activeOpacity={0.8}
        >
          <Text style={styles.speakText}>Bacakan</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#0F172A',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    borderTopWidth: 1,
    borderColor: '#1E293B',
    gap: 10,
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  liveLabelWrap: {
    flex: 1,
  },
  sectionHint: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  liveLabel: {
    fontSize: 26,
    fontWeight: '900',
    marginTop: 2,
  },
  liveCommitted: {
    color: '#4ADE80',
  },
  livePending: {
    color: '#F8FAFC',
  },
  confBadge: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  confValue: {
    color: '#38BDF8',
    fontSize: 16,
    fontWeight: '800',
  },
  meterTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
    position: 'relative',
  },
  meterFill: {
    height: '100%',
    borderRadius: 999,
  },
  thresholdMarker: {
    position: 'absolute',
    left: '75%',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#FACC15',
  },
  sentenceBox: {
    backgroundColor: '#020617',
    borderRadius: 12,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#1E293B',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sentenceContent: {
    flex: 1,
  },
  sentenceCaption: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  sentenceScroll: {
    alignItems: 'center',
    minHeight: 28,
  },
  sentenceText: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  inlineBtns: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  inlineIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  actionText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  speakBtn: {
    flex: 1.5,
    backgroundColor: '#0284C7',
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  speakBtnAuto: {
    backgroundColor: '#16A34A',
  },
  speakText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
