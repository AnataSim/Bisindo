/**
 * Reference screen displaying all 36 supported BISINDO signs:
 * 26 Alphabets (A-Z) and 10 Basic Greeting Words.
 * Tapping any card reads the label aloud in Indonesian via expo-speech.
 */

import React, { useMemo, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { BISINDO_DICTIONARY, type BisindoSignItem } from '../data/bisindoDictionary';
import { ttsService } from '../services/ttsService';

type FilterKind = 'all' | 'greeting' | 'alphabet' | 'two-hand' | 'one-hand';

const FILTERS: ReadonlyArray<{ key: FilterKind; label: string }> = [
  { key: 'all', label: 'Semua (36)' },
  { key: 'greeting', label: 'Sapaan (10)' },
  { key: 'alphabet', label: 'Abjad A-Z (26)' },
  { key: 'two-hand', label: '2 Tangan' },
  { key: 'one-hand', label: '1 Tangan' },
];

export const DictionaryScreen: React.FC = () => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [activeSpeechId, setActiveSpeechId] = useState<string | null>(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BISINDO_DICTIONARY.filter((item) => {
      if (filter === 'greeting' && item.category !== 'greeting') return false;
      if (filter === 'alphabet' && item.category !== 'alphabet') return false;
      if (filter === 'two-hand' && item.handsRequired !== 2) return false;
      if (filter === 'one-hand' && item.handsRequired !== 1) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [filter, query]);

  const handleSpeak = (item: BisindoSignItem) => {
    setActiveSpeechId(item.id);
    ttsService.speak(item.label).finally(() => {
      setTimeout(() => setActiveSpeechId(null), 900);
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Kamus Kelas BISINDO (36 Kelas)</Text>
        <Text style={styles.subtitle}>
          Ketuk kartu untuk mendengarkan pelafalan Bahasa Indonesia (id-ID).
        </Text>

        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Cari huruf atau kata sapaan..."
          placeholderTextColor="#64748B"
        />

        <FlatList
          horizontal
          data={[...FILTERS]}
          keyExtractor={(item) => item.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
          renderItem={({ item }) => {
            const selected = item.key === filter;
            return (
              <TouchableOpacity
                style={[styles.filterChip, selected && styles.filterChipActive]}
                onPress={() => setFilter(item.key)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    selected && styles.filterChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const isSpeaking = activeSpeechId === item.id;
          return (
            <TouchableOpacity
              style={[styles.card, isSpeaking && styles.cardSpeaking]}
              onPress={() => handleSpeak(item)}
              activeOpacity={0.8}
            >
              <View style={styles.cardTop}>
                <View style={styles.labelPill}>
                  <Text style={styles.cardLabel}>{item.label}</Text>
                </View>
                <View style={styles.badgesRow}>
                  <View
                    style={[
                      styles.categoryBadge,
                      item.category === 'greeting'
                        ? styles.greetingBadge
                        : styles.alphaBadge,
                    ]}
                  >
                    <Text style={styles.badgeText}>
                      {item.category === 'greeting' ? 'Sapaan' : 'Abjad'}
                    </Text>
                  </View>
                  <View style={styles.handBadge}>
                    <Text style={styles.badgeText}>{item.handsRequired} Tangan</Text>
                  </View>
                </View>
              </View>
              <Text style={styles.description}>{item.description}</Text>
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
    borderBottomWidth: 1,
    borderColor: '#1E293B',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '900',
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 12,
  },
  searchInput: {
    backgroundColor: '#0F172A',
    color: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    fontSize: 14,
  },
  filterRow: {
    gap: 8,
    paddingVertical: 4,
  },
  filterChip: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#334155',
  },
  filterChipActive: {
    backgroundColor: '#0284C7',
    borderColor: '#38BDF8',
  },
  filterChipText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 16,
    gap: 10,
    paddingBottom: 28,
  },
  card: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 8,
  },
  cardSpeaking: {
    borderColor: '#38BDF8',
    backgroundColor: '#132038',
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  labelPill: {
    flexShrink: 1,
  },
  cardLabel: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '900',
  },
  badgesRow: {
    flexDirection: 'row',
    gap: 6,
  },
  categoryBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  greetingBadge: {
    backgroundColor: 'rgba(168, 85, 247, 0.22)',
  },
  alphaBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
  },
  handBadge: {
    backgroundColor: 'rgba(34, 197, 94, 0.18)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  description: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 19,
  },
});
