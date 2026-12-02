/**
 * Reference dictionary for all 36 supported BISINDO classes:
 * 26 Alphabets (A-Z) + 10 Basic Greeting Words.
 */

export type BisindoCategory = 'alphabet' | 'greeting';

export interface BisindoSignItem {
  id: string;
  label: string;
  category: BisindoCategory;
  handsRequired: 1 | 2;
  description: string;
}

const TWO_HAND_LETTERS = new Set([
  'A', 'B', 'D', 'F', 'G', 'H', 'K', 'M', 'N', 'P', 'Q', 'S', 'T', 'W', 'X', 'Y',
]);

const LETTER_HINTS: Record<string, string> = {
  A: 'Dua tangan membentuk puncak huruf A dengan kedua jari telunjuk bertemu di atas dan ibu jari terhubung.',
  B: 'Tangan dominan menegakkan telapak/jari dan tangan kedua melengkung membentuk dua lengkungan B.',
  C: 'Satu tangan melengkung membentuk huruf C.',
  D: 'Jari telunjuk tegak pada satu tangan dan tangan lain membentuk lengkungan huruf D.',
  E: 'Jari-jari satu tangan ditekuk membentuk tiga garis horizontal huruf E.',
  F: 'Telunjuk tangan kanan menyilang di atas dua jari tangan kiri membentuk huruf F.',
  G: 'Kepalan tangan kanan diletakkan di atas telapak tangan kiri yang mengadah.',
  H: 'Dua jari telunjuk tegak sejajar dan satu jari melintang di tengah membentuk H.',
  I: 'Satu jari kelingking atau telunjuk ditegakkan lurus ke atas.',
  J: 'Jari kelingking/telunjuk bergerak melengkung ke bawah membentuk huruf J.',
  K: 'Telunjuk kiri tegak, sementara tangan kanan membentuk sudut K pada sisi telunjuk.',
  L: 'Ibu jari dan telunjuk satu tangan dibuka membentuk sudut siku-siku L.',
  M: 'Tiga jari tangan kanan ditempelkan ke telapak/jari tangan kiri membentuk huruf M.',
  N: 'Dua jari tangan kanan ditempelkan ke tangan kiri membentuk huruf N.',
  O: 'Semua ujung jari dan ibu jari satu tangan bertemu membentuk lingkaran O.',
  P: 'Telunjuk kiri tegak dan tangan kanan membentuk lingkaran atas huruf P.',
  Q: 'Dua tangan membentuk lingkaran dengan aksen garis miring di bagian bawah.',
  R: 'Jari telunjuk dan jari tengah satu tangan disilangkan.',
  S: 'Kedua jari kelingking/telunjuk saling mengait membentuk lengkungan huruf S.',
  T: 'Telunjuk kiri tegak dengan telunjuk kanan melintang di bagian atas membentuk T.',
  U: 'Jari telunjuk dan tengah diangkat membentuk lengkungan U.',
  V: 'Jari telunjuk dan tengah dibuka membentuk huruf V.',
  W: 'Tiga jari dari kedua tangan disatukan di bagian bawah membentuk huruf W.',
  X: 'Dua jari telunjuk disilangkan di tengah membentuk huruf X.',
  Y: 'Telunjuk kiri miring dan tangan kanan menopang cabang atas membentuk huruf Y.',
  Z: 'Jari telunjuk menggambar lintasan zig-zag huruf Z di udara.',
};

const ALPHABET_ITEMS: BisindoSignItem[] = Array.from({ length: 26 }, (_, idx) => {
  const letter = String.fromCharCode(65 + idx);
  return {
    id: `alpha_${letter}`,
    label: letter,
    category: 'alphabet',
    handsRequired: TWO_HAND_LETTERS.has(letter) ? 2 : 1,
    description: LETTER_HINTS[letter] ?? `Isyarat abjad BISINDO huruf ${letter}.`,
  };
});

const GREETING_ITEMS: BisindoSignItem[] = [
  {
    id: 'greet_halo',
    label: 'Halo',
    category: 'greeting',
    handsRequired: 1,
    description: 'Telapak tangan terbuka melambai lembut di depan bahu/wajah.',
  },
  {
    id: 'greet_terima_kasih',
    label: 'Terima Kasih',
    category: 'greeting',
    handsRequired: 2,
    description: 'Kedua telapak tangan merapat di depan dada atau menyentuh dagu lalu mengarah ke depan.',
  },
  {
    id: 'greet_maaf',
    label: 'Maaf',
    category: 'greeting',
    handsRequired: 2,
    description: 'Kedua telapak tangan dirapatkan di depan dada atau tangan mengepal memutar lembut di dada.',
  },
  {
    id: 'greet_tolong',
    label: 'Tolong',
    category: 'greeting',
    handsRequired: 2,
    description: 'Satu tangan mengepal dengan ibu jari ke atas di atas telapak tangan lainnya yang terbuka.',
  },
  {
    id: 'greet_apa_kabar',
    label: 'Apa Kabar',
    category: 'greeting',
    handsRequired: 2,
    description: 'Kedua tangan di depan dada bergerak terbuka ke samping dengan ekspresi bertanya.',
  },
  {
    id: 'greet_selamat_pagi',
    label: 'Selamat Pagi',
    category: 'greeting',
    handsRequired: 2,
    description: 'Kombinasi isyarat "Selamat" (tangan terbuka mengarah depan) diikuti gerakan matahari terbit.',
  },
  {
    id: 'greet_sama_sama',
    label: 'Sama-Sama',
    category: 'greeting',
    handsRequired: 2,
    description: 'Kedua jari telunjuk saling didekatkan sejajar lalu digerakkan seimbang.',
  },
  {
    id: 'greet_nama',
    label: 'Nama',
    category: 'greeting',
    handsRequired: 2,
    description: 'Dua jari dari kedua tangan saling mengetuk ringan membentuk tanda silang.',
  },
  {
    id: 'greet_ya',
    label: 'Ya',
    category: 'greeting',
    handsRequired: 1,
    description: 'Tangan mengepal mengangguk ke bawah menyerupai gerakan anggukan kepala.',
  },
  {
    id: 'greet_tidak',
    label: 'Tidak',
    category: 'greeting',
    handsRequired: 1,
    description: 'Telapak tangan atau jari telunjuk digerakkan ke kiri dan kanan untuk menolak.',
  },
];

export const BISINDO_DICTIONARY: BisindoSignItem[] = [
  ...GREETING_ITEMS,
  ...ALPHABET_ITEMS,
];
