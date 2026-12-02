"""Train StandardScaler + MLPClassifier for BISINDO and export weights to JSON for edge mobile inference."""

from __future__ import annotations

import argparse
import json
import shutil
import time
from collections import Counter
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
)
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from config import (
    CLASSES,
    DATASET_CSV,
    EVAL_REPORT_JSON,
    FEATURE_COLUMNS,
    FEATURE_DIM,
    MOBILE_WEIGHTS_JSON,
    MODEL_PKL,
    WEIGHTS_JSON,
)
from data.generate_synthetic_data import generate_synthetic_csv


def _export_weights_json(
    pipeline: Pipeline,
    weights_path: Path,
    mobile_weights_path: Path,
    metrics: dict,
) -> None:
    """Export StandardScaler + MLPClassifier weights into compact JSON for pure-TS edge inference."""
    scaler: StandardScaler = pipeline.named_steps["scaler"]
    mlp: MLPClassifier = pipeline.named_steps["mlp"]

    safe_scale = [
        float(v) if abs(float(v)) > 1e-12 else 1.0
        for v in scaler.scale_.tolist()
    ]

    layers = []
    for coef, intercept in zip(mlp.coefs_, mlp.intercepts_):
        layers.append(
            {
                "weights": [[float(x) for x in row] for row in coef.tolist()],
                "bias": [float(x) for x in intercept.tolist()],
            }
        )

    payload = {
        "model_type": "bisindo_mlp_v1",
        "feature_dim": FEATURE_DIM,
        "activation": str(mlp.activation),
        "out_activation": str(mlp.out_activation_),
        "classes": [str(c) for c in mlp.classes_.tolist()],
        "scaler": {
            "mean": [float(v) for v in scaler.mean_.tolist()],
            "scale": safe_scale,
        },
        "layers": layers,
        "metadata": metrics,
    }

    weights_path.parent.mkdir(parents=True, exist_ok=True)
    weights_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")

    mobile_weights_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(weights_path, mobile_weights_path)
    print(f"[Export] JSON weights saved -> {weights_path}")
    print(f"[Sync]   Copied weights    -> {mobile_weights_path}")


def train_model(
    csv_path: Path,
    demo_synthetic: bool = False,
    test_size: float = 0.2,
    seed: int = 42,
) -> dict:
    """Train, evaluate, persist .pkl, and export lightweight JSON weights."""
    if not csv_path.exists():
        if demo_synthetic:
            print(f"[Info] '{csv_path}' not found; generating synthetic dataset (--demo-synthetic)...")
            generate_synthetic_csv(output_csv=csv_path, samples_per_class=60, seed=seed, overwrite=False)
        else:
            raise FileNotFoundError(
                f"Dataset CSV not found at {csv_path}. Collect data with 1_collect_custom_data.py, "
                "extract Kaggle images with 2_extract_from_images.py, or pass --demo-synthetic."
            )

    df = pd.read_csv(csv_path)
    missing_cols = [c for c in ["label", *FEATURE_COLUMNS] if c not in df.columns]
    if missing_cols:
        raise ValueError(f"CSV is missing expected columns: {missing_cols[:5]}...")

    df = df.dropna(subset=["label", *FEATURE_COLUMNS])
    X = df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    y = df["label"].astype(str).to_numpy()

    class_counts = Counter(y.tolist())
    print(f"[Data] Loaded {len(df)} samples across {len(class_counts)} classes from {csv_path}")

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=test_size,
        stratify=y,
        random_state=seed,
    )

    min_train_count = min(Counter(y_train.tolist()).values())
    use_early_stopping = min_train_count >= 10
    if not use_early_stopping:
        print(
            f"[Warn] Minimum class count in train split is {min_train_count} (<10); "
            "disabling early_stopping validation split for small dataset."
        )

    # Balance underrepresented classes in the TRAIN split only (never touching X_test)
    train_counts = Counter(y_train.tolist())
    max_train_count = max(train_counts.values())
    target_min_train = min(max_train_count, max(300, int(np.median(list(train_counts.values())))))
    if min_train_count < target_min_train:
        rng = np.random.default_rng(seed)
        balanced_indices: list[int] = []
        for cls_label in sorted(train_counts.keys()):
            cls_idx = np.flatnonzero(y_train == cls_label)
            if len(cls_idx) < target_min_train:
                extra = rng.choice(cls_idx, size=target_min_train - len(cls_idx), replace=True)
                balanced_indices.extend(cls_idx.tolist())
                balanced_indices.extend(extra.tolist())
            else:
                balanced_indices.extend(cls_idx.tolist())
        balanced_arr = np.asarray(balanced_indices, dtype=np.int64)
        rng.shuffle(balanced_arr)
        X_train_fit = X_train[balanced_arr]
        y_train_fit = y_train[balanced_arr]
        print(
            f"[Balance] Oversampled minority train classes to >= {target_min_train} "
            f"(fit samples: {len(X_train)} -> {len(X_train_fit)})"
        )
    else:
        X_train_fit = X_train
        y_train_fit = y_train

    pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "mlp",
                MLPClassifier(
                    hidden_layer_sizes=(128, 64),
                    activation="relu",
                    max_iter=500,
                    early_stopping=use_early_stopping,
                    random_state=seed,
                ),
            ),
        ]
    )

    t_train_start = time.perf_counter()
    pipeline.fit(X_train_fit, y_train_fit)
    train_seconds = time.perf_counter() - t_train_start

    y_pred = pipeline.predict(X_test)
    accuracy = float(accuracy_score(y_test, y_pred))
    macro_f1 = float(f1_score(y_test, y_pred, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(y_test, y_pred, average="weighted", zero_division=0))
    report_dict = classification_report(y_test, y_pred, output_dict=True, zero_division=0)
    report_text = classification_report(y_test, y_pred, zero_division=0)

    # Single-sample inference latency benchmark
    sample_vec = X_test[:1]
    latencies_ms: list[float] = []
    for i in range(min(500, max(200, len(X_test)))):
        row = X_test[i % len(X_test) : (i % len(X_test)) + 1]
        t0 = time.perf_counter()
        pipeline.predict_proba(row)
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)
    _ = sample_vec

    mean_latency_ms = float(np.mean(latencies_ms))
    p95_latency_ms = float(np.percentile(latencies_ms, 95))

    classes_sorted = [str(c) for c in pipeline.named_steps["mlp"].classes_.tolist()]
    cm = confusion_matrix(y_test, y_pred, labels=classes_sorted).tolist()

    print("\n=== Evaluation Results ===")
    print(f"Train Samples : {len(X_train)} | Test Samples: {len(X_test)}")
    print(f"Classes       : {len(classes_sorted)} (expected 36: {len(CLASSES)})")
    print(f"Test Accuracy : {accuracy * 100:.2f}% (Target >= 85.00%)")
    print(f"Macro F1      : {macro_f1 * 100:.2f}%")
    print(f"Weighted F1   : {weighted_f1 * 100:.2f}%")
    print(f"Inference Lat : {mean_latency_ms:.3f} ms avg | {p95_latency_ms:.3f} ms p95 (Target < 50 ms)")
    print(f"Train Time    : {train_seconds:.2f} s\n")
    print(report_text)

    MODEL_PKL.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "pipeline": pipeline,
            "classes": classes_sorted,
            "feature_columns": FEATURE_COLUMNS,
            "feature_dim": FEATURE_DIM,
        },
        MODEL_PKL,
    )
    print(f"[Save] Scikit-learn model -> {MODEL_PKL}")

    metrics_summary = {
        "accuracy": accuracy,
        "macro_f1": macro_f1,
        "weighted_f1": weighted_f1,
        "train_samples": int(len(X_train)),
        "test_samples": int(len(X_test)),
        "num_classes": int(len(classes_sorted)),
        "mean_inference_ms": mean_latency_ms,
        "p95_inference_ms": p95_latency_ms,
        "train_seconds": float(train_seconds),
        "dataset_csv": str(csv_path.name),
    }

    eval_payload = {
        **metrics_summary,
        "classes": classes_sorted,
        "classification_report": report_dict,
        "confusion_matrix": cm,
    }
    EVAL_REPORT_JSON.write_text(json.dumps(eval_payload, indent=2), encoding="utf-8")
    print(f"[Save] Evaluation report  -> {EVAL_REPORT_JSON}")

    _export_weights_json(
        pipeline=pipeline,
        weights_path=WEIGHTS_JSON,
        mobile_weights_path=MOBILE_WEIGHTS_JSON,
        metrics=metrics_summary,
    )

    return eval_payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Train BISINDO MLP classifier and export JSON weights.")
    parser.add_argument("--csv", type=Path, default=DATASET_CSV, help="Path to normalized landmarks CSV")
    parser.add_argument(
        "--demo-synthetic",
        action="store_true",
        help="Generate synthetic 36-class dataset ONLY if CSV does not exist yet",
    )
    parser.add_argument("--test-size", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    train_model(
        csv_path=args.csv,
        demo_synthetic=args.demo_synthetic,
        test_size=args.test_size,
        seed=args.seed,
    )


if __name__ == "__main__":
    main()
