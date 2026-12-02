"""Shared 2-hand (42 landmarks total) wrist-relative & scale normalization.

CRITICAL: This module MUST maintain 1:1 numerical parity with
``mobile-expo/src/ml/normalizer.ts``. Any change here must be mirrored there
and verified with ``tests/test_normalizer.py``.
"""

from __future__ import annotations

import math
from typing import Any, Mapping, Sequence

from config import (
    FEATURES_PER_HAND,
    FEATURE_DIM,
    LANDMARKS_PER_HAND,
)

SCALE_EPSILON = 1e-6


def _extract_xy(point: Any) -> tuple[float, float]:
    """Extract (x, y) floats from a MediaPipe landmark, dict, or sequence."""
    if hasattr(point, "x") and hasattr(point, "y"):
        return float(point.x), float(point.y)
    if isinstance(point, Mapping):
        return float(point["x"]), float(point["y"])
    if isinstance(point, (Sequence, tuple, list)) and len(point) >= 2:
        return float(point[0]), float(point[1])
    raise TypeError(f"Unsupported landmark point format: {type(point)!r}")


def _parse_side(raw: Any, mirror_x: bool = False) -> str | None:
    """Normalize a handedness label to 'left', 'right', or None."""
    if raw is None:
        return None
    label: str | None = None
    if isinstance(raw, str):
        label = raw
    elif isinstance(raw, Mapping):
        label = str(raw.get("categoryName") or raw.get("label") or "")
    elif hasattr(raw, "classification") and raw.classification:
        label = str(raw.classification[0].label)
    elif hasattr(raw, "category_name"):
        label = str(raw.category_name)
    elif isinstance(raw, Sequence) and len(raw) > 0:
        return _parse_side(raw[0], mirror_x=mirror_x)

    if not label:
        return None
    lower = label.strip().lower()
    if lower not in ("left", "right"):
        return None
    if mirror_x:
        return "right" if lower == "left" else "left"
    return lower


def normalize_single_hand(
    landmarks: Sequence[Any],
    mirror_x: bool = False,
    aspect_ratio: float = 1.0,
) -> tuple[list[float], float]:
    """Normalize 21 (x, y) landmarks of a single hand into a 42-float vector.

    Steps:
    1. Apply optional horizontal mirror (1 - x) and scale x by ``aspect_ratio``
       (image_width / image_height) so Euclidean normalization is invariant to
       camera/image aspect ratios (1:1 square vs 3:4 portrait vs 16:9).
    2. Subtract wrist landmark (index 0) from all 21 points so wrist is (0, 0).
    3. Divide all relative coordinates by the maximum Euclidean distance from
       the wrist across all 21 points, bounding every value within [-1.0, 1.0]
       and providing distance invariance (0.5m - 1.5m).

    Returns:
        (normalized_42_vector, wrist_x)
    """
    if len(landmarks) < LANDMARKS_PER_HAND:
        return [0.0] * FEATURES_PER_HAND, 0.0

    safe_aspect = float(aspect_ratio) if aspect_ratio and aspect_ratio > 0 else 1.0
    coords: list[tuple[float, float]] = []
    for i in range(LANDMARKS_PER_HAND):
        x, y = _extract_xy(landmarks[i])
        if mirror_x:
            x = 1.0 - x
        coords.append((x * safe_aspect, y))

    wrist_x, wrist_y = coords[0]
    rel: list[tuple[float, float]] = []
    max_dist = 0.0

    for x, y in coords:
        dx = x - wrist_x
        dy = y - wrist_y
        rel.append((dx, dy))
        dist = math.hypot(dx, dy)
        if dist > max_dist:
            max_dist = dist

    if max_dist <= SCALE_EPSILON:
        return [0.0] * FEATURES_PER_HAND, wrist_x

    out: list[float] = []
    inv_scale = 1.0 / max_dist
    for dx, dy in rel:
        out.append(dx * inv_scale)
        out.append(dy * inv_scale)
    return out, wrist_x


def normalize_hands(
    hands: Sequence[Sequence[Any]] | None,
    handedness: Sequence[Any] | None = None,
    mirror_x: bool = False,
    aspect_ratio: float = 1.0,
) -> list[float]:
    """Convert 0, 1, or 2 detected hands into a fixed 84-dim feature vector.

    Layout: ``[Left_Hand_42, Right_Hand_42]``.
    - 0 hands: returns 84 zeros.
    - 1 hand: places into Left slot [0..41] or Right slot [42..83] using
      handedness (defaults to Left slot if handedness is unknown), zero-padding
      the unused slot with 42 zeros.
    - 2 hands: assigns Left and Right slots via handedness when distinct,
      falling back to ascending wrist X-coordinate if handedness is missing or
      duplicated.
    """
    if not hands:
        return [0.0] * FEATURE_DIM

    parsed: list[tuple[list[float], float, str | None, int]] = []
    for idx, hand in enumerate(hands):
        if len(hand) < LANDMARKS_PER_HAND:
            continue
        vec, wrist_x = normalize_single_hand(hand, mirror_x=mirror_x, aspect_ratio=aspect_ratio)
        side = (
            _parse_side(handedness[idx], mirror_x=mirror_x)
            if handedness is not None and idx < len(handedness)
            else None
        )
        parsed.append((vec, wrist_x, side, idx))
        if len(parsed) == 2:
            break

    if not parsed:
        return [0.0] * FEATURE_DIM

    zero_hand = [0.0] * FEATURES_PER_HAND

    if len(parsed) == 1:
        vec, _, side, _ = parsed[0]
        if side == "right":
            return zero_hand + vec
        return vec + zero_hand

    (vec0, wx0, s0, _), (vec1, wx1, s1, _) = parsed[0], parsed[1]

    if s0 == "left" and s1 == "right":
        return vec0 + vec1
    if s0 == "right" and s1 == "left":
        return vec1 + vec0

    # Deterministic fallback when handedness is absent or identical
    if wx0 <= wx1:
        return vec0 + vec1
    return vec1 + vec0


def extract_mediapipe_hands(
    mp_results: Any,
) -> tuple[list[list[dict[str, float]]], list[str]]:
    """Extract serializable landmarks & handedness lists from MediaPipe Hands results."""
    hands_out: list[list[dict[str, float]]] = []
    handedness_out: list[str] = []

    if not mp_results or not getattr(mp_results, "multi_hand_landmarks", None):
        return hands_out, handedness_out

    multi_handedness = getattr(mp_results, "multi_handedness", None) or []
    for idx, hand_lms in enumerate(mp_results.multi_hand_landmarks[:2]):
        points = [
            {"x": float(lm.x), "y": float(lm.y), "z": float(lm.z)}
            for lm in hand_lms.landmark
        ]
        hands_out.append(points)
        if idx < len(multi_handedness) and multi_handedness[idx].classification:
            handedness_out.append(str(multi_handedness[idx].classification[0].label))
        else:
            handedness_out.append("Unknown")

    return hands_out, handedness_out
