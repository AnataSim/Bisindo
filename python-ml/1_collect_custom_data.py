"""Interactive OpenCV webcam tool to record custom BISINDO hand landmarks to CSV.

Example usage:
    python 1_collect_custom_data.py --label Halo --samples 150
    python 1_collect_custom_data.py
"""

from __future__ import annotations

import argparse
import csv
import time
from pathlib import Path

import cv2

from config import (
    CAMERA_HEIGHT,
    CAMERA_WIDTH,
    CLASSES,
    DATASET_CSV,
    FEATURE_COLUMNS,
    resolve_label,
)
from utils.landmark_normalizer import extract_mediapipe_hands, normalize_hands
from utils.mediapipe_helper import (
    create_hands_detector,
    draw_hand_skeletons,
    draw_roi_guide_box,
    process_bgr_frame,
)


def _append_rows(csv_path: Path, rows: list[list[object]]) -> None:
    """Append labeled 84-dim landmark rows to CSV, creating header if needed."""
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    write_header = not csv_path.exists() or csv_path.stat().st_size == 0
    with csv_path.open("a", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        if write_header:
            writer.writerow(["label", *FEATURE_COLUMNS])
        writer.writerows(rows)


def collect_interactive(
    initial_label: str,
    samples_target: int,
    countdown_sec: float,
    camera_index: int,
    mirror: bool,
    output_csv: Path,
) -> None:
    """Run webcam capture loop with ROI box, countdown, and auto-recording."""
    class_idx = CLASSES.index(initial_label) if initial_label in CLASSES else 0
    active_label = initial_label if initial_label else CLASSES[class_idx]

    cap = cv2.VideoCapture(camera_index)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, CAMERA_WIDTH)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, CAMERA_HEIGHT)

    if not cap.isOpened():
        raise RuntimeError(f"Could not open webcam at index {camera_index}")

    detector = create_hands_detector(static_image_mode=False)
    state = "IDLE"  # IDLE -> COUNTDOWN -> RECORDING
    countdown_start = 0.0
    recorded_rows: list[list[object]] = []

    print("=== BISINDO Custom Data Collector ===")
    print("Controls:")
    print("  SPACE : Start countdown & record batch")
    print("  [ / ] : Previous / Next class label")
    print("  N     : Type custom class name in terminal")
    print("  Q/ESC : Quit")

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break

            if mirror:
                frame = cv2.flip(frame, 1)

            results = process_bgr_frame(detector, frame)
            hands, handedness = extract_mediapipe_hands(results)
            hand_count = len(hands)

            draw_roi_guide_box(frame, active_hands=hand_count)
            draw_hand_skeletons(frame, results)

            now = time.perf_counter()

            if state == "COUNTDOWN":
                remaining = countdown_sec - (now - countdown_start)
                if remaining <= 0:
                    state = "RECORDING"
                    recorded_rows = []
                else:
                    cv2.putText(
                        frame,
                        f"MULAI DALAM {remaining:.1f}s",
                        (175, 240),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        1.1,
                        (0, 215, 255),
                        3,
                        cv2.LINE_AA,
                    )

            elif state == "RECORDING":
                if hand_count > 0:
                    vec = normalize_hands(hands, handedness)
                    recorded_rows.append([active_label, *vec])

                progress = len(recorded_rows)
                cv2.rectangle(frame, (20, 435), (620, 458), (40, 40, 40), -1)
                fill_w = int(600 * min(1.0, progress / max(1, samples_target)))
                cv2.rectangle(frame, (20, 435), (20 + fill_w, 458), (46, 204, 113), -1)
                cv2.putText(
                    frame,
                    f"RECORDING [{active_label}]: {progress}/{samples_target}",
                    (24, 425),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.65,
                    (46, 204, 113),
                    2,
                    cv2.LINE_AA,
                )

                if progress >= samples_target:
                    _append_rows(output_csv, recorded_rows)
                    print(f"[Saved] +{len(recorded_rows)} samples for '{active_label}' -> {output_csv}")
                    recorded_rows = []
                    state = "IDLE"

            # Top HUD banner
            cv2.rectangle(frame, (0, 0), (640, 42), (18, 22, 30), -1)
            cv2.putText(
                frame,
                f"Kelas: {active_label} | Tangan: {hand_count}/2 | Mode: {state}",
                (14, 28),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.62,
                (240, 244, 250),
                2,
                cv2.LINE_AA,
            )
            cv2.putText(
                frame,
                "[SPACE] Rekam  |  [ / ] Ganti Kelas  |  [N] Ketik  |  [Q] Keluar",
                (14, 472),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.45,
                (190, 200, 215),
                1,
                cv2.LINE_AA,
            )

            cv2.imshow("BISINDO Data Collector (640x480)", frame)
            key = cv2.waitKey(1) & 0xFF

            if key in (ord("q"), 27):
                break
            elif key == ord(" ") and state == "IDLE":
                state = "COUNTDOWN"
                countdown_start = time.perf_counter()
            elif key == ord("[") and state == "IDLE":
                class_idx = (class_idx - 1) % len(CLASSES)
                active_label = CLASSES[class_idx]
            elif key == ord("]") and state == "IDLE":
                class_idx = (class_idx + 1) % len(CLASSES)
                active_label = CLASSES[class_idx]
            elif key == ord("n") and state == "IDLE":
                entered = input("\nMasukkan nama kelas (contoh: Halo, Terima Kasih, A): ").strip()
                if entered:
                    active_label = resolve_label(entered)
                    if active_label in CLASSES:
                        class_idx = CLASSES.index(active_label)
                    print(f"Active class set to: {active_label}")
    finally:
        detector.close()
        cap.release()
        cv2.destroyAllWindows()


def main() -> None:
    parser = argparse.ArgumentParser(description="Collect custom BISINDO hand landmarks via webcam.")
    parser.add_argument("--label", type=str, default="Halo", help="Initial gesture label (A-Z or greeting)")
    parser.add_argument("--samples", type=int, default=150, help="Samples per recording burst")
    parser.add_argument("--countdown", type=float, default=3.0, help="Countdown seconds before capture")
    parser.add_argument("--camera", type=int, default=0, help="OpenCV camera index")
    parser.add_argument("--no-mirror", action="store_true", help="Disable horizontal selfie mirror")
    parser.add_argument("--output", type=Path, default=DATASET_CSV, help="Output CSV path")
    args = parser.parse_args()

    collect_interactive(
        initial_label=resolve_label(args.label),
        samples_target=args.samples,
        countdown_sec=args.countdown,
        camera_index=args.camera,
        mirror=not args.no_mirror,
        output_csv=args.output,
    )


if __name__ == "__main__":
    main()
