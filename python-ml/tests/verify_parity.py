"""Cross-language parity check between Python (landmark_normalizer.py + MLPClassifier)
and TypeScript (normalizer.ts + mlpInference.ts).

Asserts numerical difference < 1e-5 across normalized feature vectors and
predicted softmax probability distributions.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import joblib
import numpy as np

_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from config import MOBILE_WEIGHTS_JSON, MODEL_PKL
from utils.landmark_normalizer import normalize_hands


def _random_hand(rng: np.random.Generator, wx: float, wy: float, scale: float) -> list[dict[str, float]]:
    pts = [{"x": wx, "y": wy, "z": 0.0}]
    for i in range(1, 21):
        pts.append(
            {
                "x": float(wx + rng.uniform(-0.18, 0.18) * scale),
                "y": float(wy + rng.uniform(-0.22, 0.08) * scale),
                "z": float(rng.uniform(-0.03, 0.03)),
            }
        )
    return pts


def run_parity_verification() -> None:
    if not MODEL_PKL.exists() or not MOBILE_WEIGHTS_JSON.exists():
        raise FileNotFoundError(
            "Model artifacts missing. Run `python 3_train_mlp_model.py --demo-synthetic` first."
        )

    bundle = joblib.load(MODEL_PKL)
    pipeline = bundle["pipeline"]
    rng = np.random.default_rng(2026)

    test_cases = [
        {"name": "empty", "hands": [], "handedness": [], "mirrorX": False},
        {"name": "single_left", "hands": [_random_hand(rng, 0.32, 0.65, 1.0)], "handedness": ["Left"], "mirrorX": False},
        {"name": "single_right", "hands": [_random_hand(rng, 0.71, 0.58, 0.8)], "handedness": ["Right"], "mirrorX": False},
        {"name": "single_mirrored", "hands": [_random_hand(rng, 0.35, 0.62, 1.1)], "handedness": ["Left"], "mirrorX": True},
        {
            "name": "two_hands_normal",
            "hands": [_random_hand(rng, 0.25, 0.65, 1.0), _random_hand(rng, 0.72, 0.60, 1.15)],
            "handedness": ["Left", "Right"],
            "mirrorX": False,
        },
        {
            "name": "two_hands_swapped",
            "hands": [_random_hand(rng, 0.75, 0.64, 0.9), _random_hand(rng, 0.28, 0.62, 1.05)],
            "handedness": ["Right", "Left"],
            "mirrorX": False,
        },
        {
            "name": "two_hands_duplicate_handedness_tiebreak",
            "hands": [_random_hand(rng, 0.76, 0.64, 0.9), _random_hand(rng, 0.24, 0.62, 1.05)],
            "handedness": ["Left", "Left"],
            "mirrorX": False,
        },
        {
            "name": "degenerate_zero_scale",
            "hands": [[{"x": 0.5, "y": 0.5, "z": 0.0} for _ in range(21)]],
            "handedness": ["Left"],
            "mirrorX": False,
        },
    ]

    for idx in range(20):
        two = idx % 2 == 0
        if two:
            hands = [
                _random_hand(rng, float(rng.uniform(0.18, 0.45)), float(rng.uniform(0.45, 0.8)), float(rng.uniform(0.5, 1.5))),
                _random_hand(rng, float(rng.uniform(0.55, 0.85)), float(rng.uniform(0.45, 0.8)), float(rng.uniform(0.5, 1.5))),
            ]
            handedness = ["Left", "Right"] if idx % 4 == 0 else ["Right", "Left"]
        else:
            hands = [_random_hand(rng, float(rng.uniform(0.25, 0.75)), float(rng.uniform(0.45, 0.8)), float(rng.uniform(0.5, 1.5)))]
            handedness = ["Right"] if idx % 3 == 0 else ["Left"]
        test_cases.append(
            {
                "name": f"random_{idx}",
                "hands": hands,
                "handedness": handedness,
                "mirrorX": (idx % 5 == 0),
                "aspectRatio": 0.75 if idx % 3 == 0 else (1.333333 if idx % 3 == 1 else 1.0),
            }
        )

    py_outputs = []
    for tc in test_cases:
        vec = normalize_hands(
            tc["hands"],
            tc["handedness"],
            mirror_x=tc["mirrorX"],
            aspect_ratio=tc.get("aspectRatio", 1.0),
        )
        probs = pipeline.predict_proba(np.asarray([vec], dtype=np.float64))[0].tolist()
        best_idx = int(np.argmax(probs))
        py_outputs.append(
            {
                "name": tc["name"],
                "normalized": vec,
                "probabilities": probs,
                "label": str(pipeline.named_steps["mlp"].classes_[best_idx]),
            }
        )

    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tmp:
        json.dump(test_cases, tmp)
        tmp_path = Path(tmp.name)

    try:
        ts_runner = Path(__file__).resolve().parent / "verify_parity_ts.mjs"
        proc = subprocess.run(
            ["node", str(ts_runner), str(tmp_path), str(MOBILE_WEIGHTS_JSON)],
            capture_output=True,
            text=True,
            check=True,
        )
        ts_outputs = json.loads(proc.stdout)
    finally:
        tmp_path.unlink(missing_ok=True)

    max_feat_diff = 0.0
    max_prob_diff = 0.0
    for py_res, ts_res in zip(py_outputs, ts_outputs):
        feat_diff = float(np.max(np.abs(np.array(py_res["normalized"]) - np.array(ts_res["normalized"]))))
        prob_diff = float(np.max(np.abs(np.array(py_res["probabilities"]) - np.array(ts_res["probabilities"]))))
        max_feat_diff = max(max_feat_diff, feat_diff)
        max_prob_diff = max(max_prob_diff, prob_diff)
        assert feat_diff < 1e-5, f"Feature mismatch in {py_res['name']}: {feat_diff}"
        assert prob_diff < 1e-5, f"Probability mismatch in {py_res['name']}: {prob_diff}"
        assert py_res["label"] == ts_res["label"], (
            f"Label mismatch in {py_res['name']}: py={py_res['label']} vs ts={ts_res['label']}"
        )

    print(
        f"[PASS] Python <-> TypeScript Parity Verified across {len(test_cases)} test cases!\n"
        f"       Max Feature Vector Diff : {max_feat_diff:.3e} (threshold < 1e-5)\n"
        f"       Max Softmax Proba Diff  : {max_prob_diff:.3e} (threshold < 1e-5)"
    )


if __name__ == "__main__":
    run_parity_verification()
