"""Batch extractor: converts image or video folder datasets into normalized 84-dim CSV landmarks.

Supports structured Kaggle BISINDO datasets organized as:
- ``<dataset_dir>/<LABEL>/*.jpg``
- ``<dataset_dir>/<split>/<LABEL>/*.jpg``
- ``<dataset_dir>/images/<split>/<LABEL>/*.jpg``
- ``<dataset_dir>/raw_video/<LABEL>/*.mp4`` (samples active gesture frames)
"""

from __future__ import annotations

import argparse
import csv
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2

from config import (
    DATA_DIR,
    DATASET_CSV,
    FEATURE_COLUMNS,
    resolve_label,
)
from utils.landmark_normalizer import extract_mediapipe_hands, normalize_hands
from utils.mediapipe_helper import create_hands_detector, process_bgr_frame

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
VIDEO_EXTENSIONS = {".mp4", ".avi", ".mov", ".mkv"}
MEDIA_EXTENSIONS = IMAGE_EXTENSIONS | VIDEO_EXTENSIONS
SPLIT_DIR_NAMES = {
    "train",
    "training",
    "test",
    "testing",
    "val",
    "valid",
    "validation",
    "images",
    "raw_video",
}
IGNORED_DIR_NAMES = {"labels", "__macosx", ".git"}


def _discover_label_dirs(root_dir: Path, auto_splits: bool = True) -> list[tuple[str, Path]]:
    """Find (resolved_label, folder_path) pairs under a dataset root."""
    if not root_dir.exists():
        raise FileNotFoundError(f"Dataset directory not found: {root_dir}")

    pairs: list[tuple[str, Path]] = []
    for child in sorted(root_dir.iterdir()):
        if not child.is_dir():
            continue
        lower_name = child.name.lower()
        if lower_name in IGNORED_DIR_NAMES:
            continue

        direct_media = any(
            p.is_file() and p.suffix.lower() in MEDIA_EXTENSIONS
            for p in child.iterdir()
        )
        if direct_media:
            pairs.append((resolve_label(child.name), child))
        elif auto_splits or lower_name in SPLIT_DIR_NAMES:
            has_subdirs = any(p.is_dir() for p in child.iterdir())
            if has_subdirs:
                pairs.extend(_discover_label_dirs(child, auto_splits=auto_splits))
    return pairs


def _extract_bgr_sample(
    detector,
    img,
    label: str,
    augment_flip: bool,
    rows: list[list[object]],
) -> int:
    """Resize if needed, extract 2-hand normalized landmarks (+ optional flip), return hits."""
    h, w = img.shape[:2]
    if h <= 0 or w <= 0:
        return 0
    max_side = max(h, w)
    if max_side > 640:
        scale = 640.0 / max_side
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        h, w = img.shape[:2]

    aspect_ratio = w / float(h)
    hits = 0

    results = process_bgr_frame(detector, img)
    hands, handedness = extract_mediapipe_hands(results)
    if hands:
        rows.append([label, *normalize_hands(hands, handedness, aspect_ratio=aspect_ratio)])
        hits += 1

    if augment_flip:
        flipped = cv2.flip(img, 1)
        flip_results = process_bgr_frame(detector, flipped)
        f_hands, f_handedness = extract_mediapipe_hands(flip_results)
        if f_hands:
            rows.append([label, *normalize_hands(f_hands, f_handedness, aspect_ratio=aspect_ratio)])
            hits += 1

    return hits


def _extract_label_folder_worker(
    task: tuple[str, str, bool, int],
) -> tuple[str, int, int, int, list[list[object]]]:
    """Process all images and videos for one (label, folder) unit in a dedicated worker."""
    label, folder_str, augment_flip, frames_per_video = task
    folder = Path(folder_str)
    media_files = [
        p
        for p in sorted(folder.rglob("*"))
        if p.is_file() and p.suffix.lower() in MEDIA_EXTENSIONS
    ]

    detector = create_hands_detector(static_image_mode=True)
    rows: list[list[object]] = []
    skipped = 0
    try:
        for media_path in media_files:
            ext = media_path.suffix.lower()
            if ext in IMAGE_EXTENSIONS:
                img = cv2.imread(str(media_path))
                if img is None:
                    continue
                if _extract_bgr_sample(detector, img, label, augment_flip, rows) == 0:
                    skipped += 1
            else:
                cap = cv2.VideoCapture(str(media_path))
                if not cap.isOpened():
                    continue
                total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
                if total_frames <= 0:
                    cap.release()
                    continue
                # Sample active gesture window (20%..85% of clip) to skip rest-pose start/end
                start_f = max(0, int(total_frames * 0.20))
                end_f = max(start_f + 1, int(total_frames * 0.85))
                n_samples = min(frames_per_video, max(1, end_f - start_f))
                indices = [
                    start_f + int(i * (end_f - start_f - 1) / max(1, n_samples - 1))
                    for i in range(n_samples)
                ]
                vid_hits = 0
                for frame_idx in indices:
                    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
                    ok, frame = cap.read()
                    if not ok or frame is None:
                        continue
                    vid_hits += _extract_bgr_sample(detector, frame, label, augment_flip, rows)
                cap.release()
                if vid_hits == 0:
                    skipped += 1
    finally:
        detector.close()

    return label, len(media_files), len(rows), skipped, rows


def extract_dataset(
    input_dir: Path,
    output_csv: Path,
    augment_flip: bool = True,
    overwrite: bool = False,
    auto_splits: bool = True,
    workers: int = 4,
    include_labels: set[str] | None = None,
    frames_per_video: int = 16,
) -> int:
    """Extract normalized 2-hand landmarks from labeled image/video folders into CSV."""
    label_dirs = _discover_label_dirs(input_dir, auto_splits=auto_splits)
    if include_labels is not None:
        normalized_filter = {resolve_label(lbl) for lbl in include_labels}
        label_dirs = [(lbl, p) for lbl, p in label_dirs if lbl in normalized_filter]

    if not label_dirs:
        raise RuntimeError(f"No matching labeled subdirectories found inside {input_dir}")

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    mode = "w" if overwrite or not output_csv.exists() else "a"
    write_header = mode == "w" or output_csv.stat().st_size == 0

    tasks = [(label, str(folder), augment_flip, frames_per_video) for label, folder in label_dirs]
    total_saved = 0
    total_files = 0
    skipped_no_hand = 0

    with output_csv.open(mode, newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        if write_header:
            writer.writerow(["label", *FEATURE_COLUMNS])

        if workers > 1 and len(tasks) > 1:
            with ProcessPoolExecutor(max_workers=min(workers, len(tasks))) as pool:
                for label, n_files, n_saved, n_skip, rows in pool.map(_extract_label_folder_worker, tasks):
                    writer.writerows(rows)
                    total_files += n_files
                    total_saved += n_saved
                    skipped_no_hand += n_skip
                    print(f"[{label}] files={n_files} -> saved={n_saved} (skipped={n_skip})")
        else:
            for task in tasks:
                label, n_files, n_saved, n_skip, rows = _extract_label_folder_worker(task)
                writer.writerows(rows)
                total_files += n_files
                total_saved += n_saved
                skipped_no_hand += n_skip
                print(f"[{label}] files={n_files} -> saved={n_saved} (skipped={n_skip})")

    print(
        f"\n[Done] Processed {total_files} media files | Saved {total_saved} samples | "
        f"Skipped (no hands)={skipped_no_hand} -> {output_csv}"
    )
    return total_saved


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract 2-hand normalized MediaPipe landmarks from BISINDO image or video folders."
    )
    parser.add_argument(
        "--input-dir",
        type=Path,
        default=None,
        help="Path to dataset root (<root>/<LABEL>/*.jpg|*.mp4)",
    )
    parser.add_argument(
        "--kaggle-dataset",
        type=str,
        default=None,
        help="Optional Kaggle dataset slug (e.g., agungmrf/indonesian-sign-language-bisindo)",
    )
    parser.add_argument("--output", type=Path, default=DATASET_CSV, help="Destination CSV path")
    parser.add_argument("--no-augment-flip", action="store_true", help="Disable horizontal flip augmentation")
    parser.add_argument("--overwrite", action="store_true", help="Overwrite CSV instead of appending")
    parser.add_argument("--no-auto-splits", action="store_true", help="Do not descend into train/test subfolders")
    parser.add_argument("--workers", type=int, default=4, help="Parallel worker processes")
    parser.add_argument(
        "--include-labels",
        nargs="+",
        default=None,
        help="Optional subset of class labels to extract (e.g., Halo \"Terima Kasih\")",
    )
    parser.add_argument(
        "--frames-per-video",
        type=int,
        default=16,
        help="Number of active frames sampled per video clip",
    )
    args = parser.parse_args()

    input_dir = args.input_dir
    if args.kaggle_dataset:
        if "KAGGLEHUB_CACHE" not in os.environ:
            cache_dir = DATA_DIR / "raw" / "kaggle_cache"
            cache_dir.mkdir(parents=True, exist_ok=True)
            os.environ["KAGGLEHUB_CACHE"] = str(cache_dir)
        import kagglehub

        downloaded_path = kagglehub.dataset_download(args.kaggle_dataset)
        input_dir = Path(downloaded_path)
        print(f"[KaggleHub] Downloaded '{args.kaggle_dataset}' -> {input_dir}")

    if input_dir is None:
        parser.error("Provide either --input-dir or --kaggle-dataset")

    extract_dataset(
        input_dir=input_dir,
        output_csv=args.output,
        augment_flip=not args.no_augment_flip,
        overwrite=args.overwrite,
        auto_splits=not args.no_auto_splits,
        workers=args.workers,
        include_labels=set(args.include_labels) if args.include_labels else None,
        frames_per_video=args.frames_per_video,
    )


if __name__ == "__main__":
    main()
