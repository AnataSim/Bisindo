"""Unit tests for landmark_normalizer.py and BISINDO label configuration."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from config import ALPHABET_CLASSES, CLASSES, FEATURE_DIM, GREETING_CLASSES, resolve_label
from utils.landmark_normalizer import normalize_hands


def _make_sample_hand(offset_x: float = 0.5, offset_y: float = 0.5, scale: float = 1.0) -> list[dict[str, float]]:
    return [
        {
            "x": offset_x + (i * 0.012) * scale,
            "y": offset_y - (i * 0.015) * scale,
            "z": 0.0,
        }
        for i in range(21)
    ]


class TestLandmarkNormalizer(unittest.TestCase):
    def test_classes_count(self) -> None:
        self.assertEqual(len(ALPHABET_CLASSES), 26)
        self.assertEqual(len(GREETING_CLASSES), 10)
        self.assertEqual(len(CLASSES), 36)
        self.assertEqual(resolve_label("terima_kasih"), "Terima Kasih")
        self.assertEqual(resolve_label("a"), "A")

    def test_empty_hands_zero_padded(self) -> None:
        vec = normalize_hands([])
        self.assertEqual(len(vec), FEATURE_DIM)
        self.assertTrue(all(v == 0.0 for v in vec))

    def test_single_hand_padding_and_bounds(self) -> None:
        hand = _make_sample_hand(0.4, 0.7, scale=1.0)
        vec_left = normalize_hands([hand], ["Left"])
        self.assertEqual(len(vec_left), 84)
        self.assertEqual(vec_left[0], 0.0)
        self.assertEqual(vec_left[1], 0.0)
        self.assertTrue(all(v == 0.0 for v in vec_left[42:]))
        self.assertTrue(all(-1.0 - 1e-9 <= v <= 1.0 + 1e-9 for v in vec_left))

        vec_right = normalize_hands([hand], ["Right"])
        self.assertTrue(all(v == 0.0 for v in vec_right[:42]))
        self.assertEqual(vec_right[42], 0.0)
        self.assertEqual(vec_right[43], 0.0)

    def test_translation_and_scale_invariance(self) -> None:
        h_near = _make_sample_hand(0.3, 0.8, scale=1.5)
        h_far = _make_sample_hand(0.7, 0.4, scale=0.5)
        v_near = normalize_hands([h_near], ["Left"])
        v_far = normalize_hands([h_far], ["Left"])
        for a, b in zip(v_near, v_far):
            self.assertAlmostEqual(a, b, places=9)

    def test_two_hand_deterministic_ordering(self) -> None:
        h_left = _make_sample_hand(0.2, 0.6, scale=1.0)
        h_right = _make_sample_hand(0.8, 0.6, scale=1.2)
        v_ordered = normalize_hands([h_left, h_right], ["Left", "Right"])
        v_swapped = normalize_hands([h_right, h_left], ["Right", "Left"])
        v_missing_handedness = normalize_hands([h_right, h_left], None)
        for a, b, c in zip(v_ordered, v_swapped, v_missing_handedness):
            self.assertAlmostEqual(a, b, places=9)
            self.assertAlmostEqual(a, c, places=9)

    def test_degenerate_zero_scale_hand(self) -> None:
        collapsed = [{"x": 0.5, "y": 0.5, "z": 0.0} for _ in range(21)]
        vec = normalize_hands([collapsed], ["Left"])
        self.assertEqual(vec, [0.0] * 84)

    def test_aspect_ratio_invariance(self) -> None:
        # A square hand on a 1:1 image vs the exact same pixel hand on a 3:4 (0.75) portrait image
        hand_square = _make_sample_hand(0.4, 0.7, scale=1.0)
        hand_portrait = [
            {"x": pt["x"] / 0.75, "y": pt["y"], "z": 0.0}
            for pt in hand_square
        ]
        v_sq = normalize_hands([hand_square], ["Left"], aspect_ratio=1.0)
        v_port = normalize_hands([hand_portrait], ["Left"], aspect_ratio=0.75)
        for a, b in zip(v_sq, v_port):
            self.assertAlmostEqual(a, b, places=9)


if __name__ == "__main__":
    unittest.main()
