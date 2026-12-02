"""Central configuration for the BISINDO Edge Translator Python ML pipeline."""

from __future__ import annotations

import re
from pathlib import Path

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
PYTHON_ML_DIR = Path(__file__).resolve().parent
REPO_ROOT = PYTHON_ML_DIR.parent
DATA_DIR = PYTHON_ML_DIR / "data"
ARTIFACTS_DIR = PYTHON_ML_DIR / "artifacts"
MOBILE_MODELS_DIR = REPO_ROOT / "mobile-expo" / "assets" / "models"

DATASET_CSV = DATA_DIR / "bisindo_landmarks.csv"
MODEL_PKL = ARTIFACTS_DIR / "bisindo_mlp.pkl"
WEIGHTS_JSON = ARTIFACTS_DIR / "bisindo_mlp_weights.json"
EVAL_REPORT_JSON = ARTIFACTS_DIR / "evaluation_report.json"
MOBILE_WEIGHTS_JSON = MOBILE_MODELS_DIR / "bisindo_mlp_weights.json"

# ---------------------------------------------------------------------------
# Classes: 26 BISINDO Alphabets (A-Z) + 10 Basic Greeting Words (36 total)
# ---------------------------------------------------------------------------
ALPHABET_CLASSES: list[str] = [chr(code) for code in range(ord("A"), ord("Z") + 1)]
GREETING_CLASSES: list[str] = [
    "Halo",
    "Terima Kasih",
    "Maaf",
    "Tolong",
    "Apa Kabar",
    "Selamat Pagi",
    "Sama-Sama",
    "Nama",
    "Ya",
    "Tidak",
]
CLASSES: list[str] = ALPHABET_CLASSES + GREETING_CLASSES

# Map normalized folder/CLI tokens back to canonical class names.
_CANONICAL_LOOKUP: dict[str, str] = {}
for _cls in CLASSES:
    _norm = re.sub(r"[^a-z0-9]+", "", _cls.lower())
    _CANONICAL_LOOKUP[_norm] = _cls

# Common dataset folder aliases (e.g., Kaggle datasets)
_EXTRA_ALIASES: dict[str, str] = {
    "terimakasih": "Terima Kasih",
    "apakabar": "Apa Kabar",
    "selamatpagi": "Selamat Pagi",
    "samasama": "Sama-Sama",
    "hello": "Halo",
    "hai": "Halo",
    "iya": "Ya",
    "tidak": "Tidak",
}
_CANONICAL_LOOKUP.update(_EXTRA_ALIASES)


def resolve_label(raw_label: str) -> str:
    """Resolve a raw folder name or user input to a canonical BISINDO class label."""
    cleaned = raw_label.strip()
    key = re.sub(r"[^a-z0-9]+", "", cleaned.lower())
    if key in _CANONICAL_LOOKUP:
        return _CANONICAL_LOOKUP[key]
    return cleaned


# ---------------------------------------------------------------------------
# Landmark & Feature Dimensions
# ---------------------------------------------------------------------------
MAX_NUM_HANDS = 2
LANDMARKS_PER_HAND = 21
COORDS_PER_LANDMARK = 2  # (x, y)
FEATURES_PER_HAND = LANDMARKS_PER_HAND * COORDS_PER_LANDMARK  # 42
FEATURE_DIM = MAX_NUM_HANDS * FEATURES_PER_HAND  # 84

FEATURE_COLUMNS: list[str] = [
    f"{side}_{idx}_{axis}"
    for side in ("L", "R")
    for idx in range(LANDMARKS_PER_HAND)
    for axis in ("x", "y")
]

# ---------------------------------------------------------------------------
# MediaPipe & Inference Hyperparameters
# ---------------------------------------------------------------------------
MIN_DETECTION_CONFIDENCE = 0.6
MIN_TRACKING_CONFIDENCE = 0.6

CAMERA_WIDTH = 640
CAMERA_HEIGHT = 480

# Anti-flicker smoothing parameters (mirrored in mobile-expo/src/ml/predictionSmoother.ts)
CONFIDENCE_THRESHOLD = 0.75
SMOOTHING_WINDOW_SIZE = 6
SMOOTHING_MIN_VOTES = 4
COOLDOWN_MS = 1200

# Two-hand BISINDO reference (helps synthetic simulation & dictionary metadata)
TWO_HAND_ALPHABET_SET = {
    "A", "B", "D", "F", "G", "H", "K", "M", "N", "P", "Q", "S", "T", "W", "X", "Y"
}
