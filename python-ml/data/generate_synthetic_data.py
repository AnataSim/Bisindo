"""Generate a geometrically structured synthetic 2-hand landmark dataset.

Produces 21-point synthetic hand(s) for all 36 BISINDO classes (26 alphabets +
10 greeting words), passes every generated pose through ``normalize_hands`` so
wrist-centering and scale normalization invariants hold, and writes
``data/bisindo_landmarks.csv``.

Use ONLY for pipeline validation and smoke testing before collecting/importing
real BISINDO hand landmark datasets.
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd

# Allow running directly as ``python data/generate_synthetic_data.py``
_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from config import (
    CLASSES,
    DATASET_CSV,
    FEATURE_COLUMNS,
    TWO_HAND_ALPHABET_SET,
)
from utils.landmark_normalizer import normalize_hands

# Base 21-landmark hand angles/lengths in neutral open-palm posture
_FINGER_BASE_ANGLES = [-0.65, -0.25, 0.0, 0.25, 0.55]  # Thumb, Index, Middle, Ring, Pinky
_FINGER_LENGTHS = [
    (0.05, 0.04, 0.035, 0.03),  # Thumb (CMC..TIP)
    (0.11, 0.055, 0.04, 0.03),  # Index
    (0.115, 0.06, 0.045, 0.032),  # Middle
    (0.105, 0.055, 0.04, 0.03),  # Ring
    (0.09, 0.045, 0.035, 0.025),  # Pinky
]


def _synthesize_21_hand(
    finger_curls: np.ndarray,
    spread: float,
    wrist_xy: tuple[float, float],
    scale: float,
    rotation: float,
    mirror: bool,
    rng: np.random.Generator,
) -> list[dict[str, float]]:
    """Build a realistic 21-point hand skeleton with controlled finger curls & pose."""
    points: list[tuple[float, float]] = [(0.0, 0.0)]  # Landmark 0: Wrist
    sign = -1.0 if mirror else 1.0

    for f_idx in range(5):
        curl = float(np.clip(finger_curls[f_idx], 0.0, 1.0))
        base_angle = _FINGER_BASE_ANGLES[f_idx] * (1.0 + spread * 0.45) * sign
        # Point upward (-Y) in image space
        angle = -math.pi / 2.0 + base_angle
        seg_lens = _FINGER_LENGTHS[f_idx]

        # MCP/CMC joint
        cx = math.cos(angle) * seg_lens[0]
        cy = math.sin(angle) * seg_lens[0]
        points.append((cx, cy))

        # Subsequent 3 phalanges curl inward/downward smoothly based on curl factor
        cur_x, cur_y = cx, cy
        cur_angle = angle
        for seg_idx in range(1, 4):
            cur_angle += curl * 0.65 * sign
            # Curl shrinks apparent 2D projection length slightly (foreshortening)
            foreshorten = 1.0 - 0.38 * curl
            step = seg_lens[seg_idx] * foreshorten
            cur_x += math.cos(cur_angle) * step
            cur_y += math.sin(cur_angle) * step
            points.append((cur_x, cur_y))

    # Apply 2D rotation, camera-distance scale, translation, and natural landmark jitter
    cos_r = math.cos(rotation)
    sin_r = math.sin(rotation)
    wx, wy = wrist_xy
    hand_dicts: list[dict[str, float]] = []
    for px, py in points:
        rx = (px * cos_r - py * sin_r) * scale + wx + float(rng.normal(0.0, 0.004 * scale))
        ry = (px * sin_r + py * cos_r) * scale + wy + float(rng.normal(0.0, 0.004 * scale))
        hand_dicts.append({"x": rx, "y": ry, "z": 0.0})
    return hand_dicts


def _class_signature(class_idx: int, label: str) -> tuple[bool, np.ndarray, np.ndarray, float, float]:
    """Deterministically define a distinct 1-hand or 2-hand signature for each class."""
    class_rng = np.random.default_rng(10_000 + class_idx)
    is_two_hand = (label in TWO_HAND_ALPHABET_SET) or (class_idx >= 26 and class_idx % 2 == 0)

    # Generate distinct finger curl patterns [0..1] for left and right hands
    left_curls = class_rng.uniform(0.05, 0.95, size=5)
    right_curls = class_rng.uniform(0.05, 0.95, size=5)
    left_rot = float(class_rng.uniform(-0.55, 0.55))
    right_rot = float(class_rng.uniform(-0.55, 0.55))
    return is_two_hand, left_curls, right_curls, left_rot, right_rot


def generate_synthetic_csv(
    output_csv: Path = DATASET_CSV,
    samples_per_class: int = 60,
    seed: int = 42,
    overwrite: bool = False,
) -> Path:
    """Create ``bisindo_landmarks.csv`` with synthetic normalized samples for all 36 classes."""
    if output_csv.exists() and not overwrite:
        return output_csv

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)
    rows: list[list[object]] = []

    for class_idx, label in enumerate(CLASSES):
        is_two_hand, l_curls, r_curls, l_rot, r_rot = _class_signature(class_idx, label)
        for _ in range(samples_per_class):
            scale = float(rng.uniform(0.55, 1.45))  # Simulate 0.5m - 1.5m distance variation
            spread = float(rng.normal(0.0, 0.1))

            if is_two_hand:
                h_left = _synthesize_21_hand(
                    finger_curls=np.clip(l_curls + rng.normal(0.0, 0.04, 5), 0.0, 1.0),
                    spread=spread,
                    wrist_xy=(float(rng.uniform(0.22, 0.42)), float(rng.uniform(0.55, 0.78))),
                    scale=scale,
                    rotation=l_rot + float(rng.normal(0.0, 0.06)),
                    mirror=False,
                    rng=rng,
                )
                h_right = _synthesize_21_hand(
                    finger_curls=np.clip(r_curls + rng.normal(0.0, 0.04, 5), 0.0, 1.0),
                    spread=spread,
                    wrist_xy=(float(rng.uniform(0.58, 0.78)), float(rng.uniform(0.55, 0.78))),
                    scale=scale * float(rng.uniform(0.92, 1.08)),
                    rotation=r_rot + float(rng.normal(0.0, 0.06)),
                    mirror=True,
                    rng=rng,
                )
                features = normalize_hands([h_left, h_right], ["Left", "Right"])
            else:
                # Single-hand signs predominantly use Right hand (with occasional Left sample)
                use_right = rng.random() > 0.15
                side = "Right" if use_right else "Left"
                curls = r_curls if use_right else l_curls
                rot = r_rot if use_right else l_rot
                h_single = _synthesize_21_hand(
                    finger_curls=np.clip(curls + rng.normal(0.0, 0.04, 5), 0.0, 1.0),
                    spread=spread,
                    wrist_xy=(float(rng.uniform(0.35, 0.65)), float(rng.uniform(0.55, 0.78))),
                    scale=scale,
                    rotation=rot + float(rng.normal(0.0, 0.06)),
                    mirror=use_right,
                    rng=rng,
                )
                features = normalize_hands([h_single], [side])

            rows.append([label, *features])

    df = pd.DataFrame(rows, columns=["label", *FEATURE_COLUMNS])
    df.to_csv(output_csv, index=False)
    print(f"[Synthetic] Generated {len(df)} samples across {len(CLASSES)} classes -> {output_csv}")
    return output_csv


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate synthetic BISINDO landmarks CSV.")
    parser.add_argument("--output", type=Path, default=DATASET_CSV, help="Destination CSV path")
    parser.add_argument("--samples-per-class", type=int, default=60)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--force", action="store_true", help="Overwrite existing CSV if present")
    args = parser.parse_args()
    generate_synthetic_csv(
        output_csv=args.output,
        samples_per_class=args.samples_per_class,
        seed=args.seed,
        overwrite=args.force,
    )


if __name__ == "__main__":
    main()
