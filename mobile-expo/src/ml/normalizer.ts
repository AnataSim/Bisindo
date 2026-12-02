/**
 * Exact TypeScript port of python-ml/utils/landmark_normalizer.py.
 *
 * Produces a fixed 84-dimensional feature vector [Left_Hand_42, Right_Hand_42]
 * with wrist-relative coordinates and max-Euclidean-distance scale normalization
 * bounded in [-1, 1] for distance invariance (0.5m - 1.5m).
 *
 * CRITICAL: Must preserve 1:1 numerical parity with Python's normalize_hands().
 */

import type { HandLandmark, HandednessInput } from '../types/bisindo';

export const MAX_NUM_HANDS = 2;
export const LANDMARKS_PER_HAND = 21;
export const FEATURES_PER_HAND = LANDMARKS_PER_HAND * 2; // 42
export const FEATURE_DIM = MAX_NUM_HANDS * FEATURES_PER_HAND; // 84
export const SCALE_EPSILON = 1e-6;

function parseSide(raw: HandednessInput | undefined, mirrorX: boolean): 'left' | 'right' | null {
  if (!raw) return null;

  let label = '';
  if (typeof raw === 'string') {
    label = raw;
  } else if (Array.isArray(raw)) {
    if (raw.length === 0) return null;
    label = raw[0]?.categoryName ?? '';
  } else if (typeof raw === 'object' && 'categoryName' in raw) {
    label = raw.categoryName ?? '';
  }

  const lower = label.trim().toLowerCase();
  if (lower !== 'left' && lower !== 'right') {
    return null;
  }
  if (mirrorX) {
    return lower === 'left' ? 'right' : 'left';
  }
  return lower;
}

export function extractHandednessLabel(raw: HandednessInput | undefined, mirrorX = false): string {
  const side = parseSide(raw, mirrorX);
  if (side === 'left') return 'Left';
  if (side === 'right') return 'Right';
  return 'Unknown';
}

export function normalizeSingleHand(
  landmarks: HandLandmark[],
  mirrorX = false,
  aspectRatio = 1.0
): { vector: number[]; wristX: number } {
  if (!landmarks || landmarks.length < LANDMARKS_PER_HAND) {
    return { vector: new Array<number>(FEATURES_PER_HAND).fill(0), wristX: 0 };
  }

  const safeAspect = aspectRatio > 0 ? aspectRatio : 1.0;
  const coordsX = new Array<number>(LANDMARKS_PER_HAND);
  const coordsY = new Array<number>(LANDMARKS_PER_HAND);

  for (let i = 0; i < LANDMARKS_PER_HAND; i += 1) {
    const pt = landmarks[i];
    const xRaw = mirrorX ? 1.0 - Number(pt.x) : Number(pt.x);
    coordsX[i] = xRaw * safeAspect;
    coordsY[i] = Number(pt.y);
  }

  const wristX = coordsX[0];
  const wristY = coordsY[0];
  const relX = new Array<number>(LANDMARKS_PER_HAND);
  const relY = new Array<number>(LANDMARKS_PER_HAND);
  let maxDist = 0;

  for (let i = 0; i < LANDMARKS_PER_HAND; i += 1) {
    const dx = coordsX[i] - wristX;
    const dy = coordsY[i] - wristY;
    relX[i] = dx;
    relY[i] = dy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxDist) {
      maxDist = dist;
    }
  }

  if (maxDist <= SCALE_EPSILON) {
    return { vector: new Array<number>(FEATURES_PER_HAND).fill(0), wristX };
  }

  const invScale = 1.0 / maxDist;
  const vector = new Array<number>(FEATURES_PER_HAND);
  for (let i = 0; i < LANDMARKS_PER_HAND; i += 1) {
    vector[i * 2] = relX[i] * invScale;
    vector[i * 2 + 1] = relY[i] * invScale;
  }

  return { vector, wristX };
}

export function normalizeHands(
  hands: HandLandmark[][] | null | undefined,
  handedness?: HandednessInput[] | null,
  mirrorX = false,
  aspectRatio = 1.0
): number[] {
  if (!hands || hands.length === 0) {
    return new Array<number>(FEATURE_DIM).fill(0);
  }

  interface ParsedHand {
    vector: number[];
    wristX: number;
    side: 'left' | 'right' | null;
  }

  const parsed: ParsedHand[] = [];
  for (let i = 0; i < hands.length; i += 1) {
    const hand = hands[i];
    if (!hand || hand.length < LANDMARKS_PER_HAND) {
      continue;
    }
    const { vector, wristX } = normalizeSingleHand(hand, mirrorX, aspectRatio);
    const side = handedness && i < handedness.length ? parseSide(handedness[i], mirrorX) : null;
    parsed.push({ vector, wristX, side });
    if (parsed.length === MAX_NUM_HANDS) {
      break;
    }
  }

  if (parsed.length === 0) {
    return new Array<number>(FEATURE_DIM).fill(0);
  }

  const zeroHand = new Array<number>(FEATURES_PER_HAND).fill(0);

  if (parsed.length === 1) {
    const single = parsed[0];
    if (single.side === 'right') {
      return zeroHand.concat(single.vector);
    }
    return single.vector.concat(zeroHand);
  }

  const h0 = parsed[0];
  const h1 = parsed[1];

  if (h0.side === 'left' && h1.side === 'right') {
    return h0.vector.concat(h1.vector);
  }
  if (h0.side === 'right' && h1.side === 'left') {
    return h1.vector.concat(h0.vector);
  }

  // Deterministic tie-breaking via wrist X-coordinate when handedness is absent or duplicated
  if (h0.wristX <= h1.wristX) {
    return h0.vector.concat(h1.vector);
  }
  return h1.vector.concat(h0.vector);
}
