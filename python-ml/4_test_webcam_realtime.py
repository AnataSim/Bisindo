"""Standalone Python OpenCV real-time tester with FPS/latency HUD and anti-flicker smoothing."""

from __future__ import annotations

import argparse
import time
from collections import Counter, deque
from pathlib import Path

import cv2
import joblib
import numpy as np

from config import (
    CAMERA_HEIGHT,
    CAMERA_WIDTH,
    CONFIDENCE_THRESHOLD,
    COOLDOWN_MS,
    MODEL_PKL,
    SMOOTHING_MIN_VOTES,
    SMOOTHING_WINDOW_SIZE,
)
from utils.landmark_normalizer import extract_mediapipe_hands, normalize_hands
from utils.mediapipe_helper import (
    create_hands_detector,
    draw_hand_skeletons,
    draw_roi_guide_box,
    process_bgr_frame,
)


class PredictionSmoother:
    """Sliding-window majority vote + confidence threshold + cooldown debouncer."""

    def __init__(
        self,
        window_size: int = SMOOTHING_WINDOW_SIZE,
        min_votes: int = SMOOTHING_MIN_VOTES,
        confidence_threshold: float = CONFIDENCE_THRESHOLD,
        cooldown_ms: int = COOLDOWN_MS,
    ) -> None:
        self.window_size = window_size
        self.min_votes = min_votes
        self.confidence_threshold = confidence_threshold
        self.cooldown_ms = cooldown_ms
        self._buffer: deque[str] = deque(maxlen=window_size)
        self._last_committed_label: str | None = None
        self._last_commit_ts_ms: float = 0.0

    def update(self, label: str | None, confidence: float, now_ms: float) -> tuple[str | None, str | None]:
        """Return (stable_label, newly_committed_token)."""
        if label is None or confidence < self.confidence_threshold:
            self._buffer.clear()
            return None, None

        self._buffer.append(label)
        counts = Counter(self._buffer)
        top_label, top_votes = counts.most_common(1)[0]
        if top_votes < self.min_votes:
            return None, None

        if (
            top_label != self._last_committed_label
            or (now_ms - self._last_commit_ts_ms) >= self.cooldown_ms
        ):
            self._last_committed_label = top_label
            self._last_commit_ts_ms = now_ms
            return top_label, top_label

        return top_label, None


def run_realtime(model_path: Path, camera_index: int, mirror: bool) -> None:
    if not model_path.exists():
        raise FileNotFoundError(
            f"Trained model not found at {model_path}. Run `python 3_train_mlp_model.py --demo-synthetic` first."
        )

    bundle = joblib.load(model_path)
    pipeline = bundle["pipeline"]
    classes = bundle["classes"]

    cap = cv2.VideoCapture(camera_index)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, CAMERA_WIDTH)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, CAMERA_HEIGHT)
    if not cap.isOpened():
        raise RuntimeError(f"Could not open webcam index {camera_index}")

    detector = create_hands_detector(static_image_mode=False)
    smoother = PredictionSmoother()
    sentence_tokens: list[str] = []
    fps_ema = 0.0
    prev_frame_ts = time.perf_counter()

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if mirror:
                frame = cv2.flip(frame, 1)

            t0 = time.perf_counter()
            results = process_bgr_frame(detector, frame)
            hands, handedness = extract_mediapipe_hands(results)

            raw_label: str | None = None
            raw_conf = 0.0
            if hands:
                h_img, w_img = frame.shape[:2]
                aspect_ratio = (w_img / h_img) if h_img > 0 else 1.0
                feat = np.asarray(
                    [normalize_hands(hands, handedness, aspect_ratio=aspect_ratio)],
                    dtype=np.float64,
                )
                probs = pipeline.predict_proba(feat)[0]
                best_idx = int(np.argmax(probs))
                raw_label = str(classes[best_idx])
                raw_conf = float(probs[best_idx])

            latency_ms = (time.perf_counter() - t0) * 1000.0
            now = time.perf_counter()
            inst_fps = 1.0 / max(1e-6, now - prev_frame_ts)
            prev_frame_ts = now
            fps_ema = inst_fps if fps_ema == 0.0 else (0.85 * fps_ema + 0.15 * inst_fps)

            stable_label, committed = smoother.update(raw_label, raw_conf, now * 1000.0)
            if committed is not None:
                if len(committed) == 1 and sentence_tokens and len(sentence_tokens[-1]) > 0 and " " not in sentence_tokens[-1]:
                    sentence_tokens.append(committed)
                else:
                    sentence_tokens.append(committed)

            draw_roi_guide_box(frame, active_hands=len(hands))
            draw_hand_skeletons(frame, results)

            # Top Telemetry HUD
            cv2.rectangle(frame, (0, 0), (640, 46), (15, 20, 28), -1)
            fps_color = (46, 204, 113) if fps_ema >= 24.0 else (0, 165, 255)
            lat_color = (46, 204, 113) if latency_ms < 50.0 else (0, 100, 255)
            cv2.putText(frame, f"FPS: {fps_ema:4.1f}", (14, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.65, fps_color, 2, cv2.LINE_AA)
            cv2.putText(frame, f"Lat: {latency_ms:4.1f}ms", (150, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.65, lat_color, 2, cv2.LINE_AA)
            cv2.putText(frame, f"Hands: {len(hands)}/2", (315, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (0, 229, 255), 2, cv2.LINE_AA)
            conf_pct = int(round(raw_conf * 100))
            cv2.putText(frame, f"Conf: {conf_pct:3d}%", (470, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (235, 240, 248), 2, cv2.LINE_AA)

            # Bottom Translation HUD
            cv2.rectangle(frame, (0, 390), (640, 480), (15, 20, 28), -1)
            live_txt = f"{stable_label} ({conf_pct}%)" if stable_label else (f"~{raw_label} ({conf_pct}%)" if raw_label else "Menunggu isyarat...")
            cv2.putText(frame, f"Live: {live_txt}", (14, 418), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (0, 229, 255), 2, cv2.LINE_AA)
            sentence_str = " ".join(sentence_tokens[-12:]) if sentence_tokens else "(kosong)"
            cv2.putText(frame, f"Teks: {sentence_str[:48]}", (14, 448), cv2.FONT_HERSHEY_SIMPLEX, 0.58, (255, 255, 255), 1, cv2.LINE_AA)
            cv2.putText(frame, "[SPACE] Spasi  [BACKSPACE] Hapus  [C] Bersihkan  [Q] Keluar", (14, 472), cv2.FONT_HERSHEY_SIMPLEX, 0.43, (170, 180, 195), 1, cv2.LINE_AA)

            cv2.imshow("BISINDO Edge Translator - Python Real-Time", frame)
            key = cv2.waitKey(1) & 0xFF
            if key in (ord("q"), 27):
                break
            elif key == ord(" "):
                sentence_tokens.append(" ")
            elif key == 8 and sentence_tokens:
                sentence_tokens.pop()
            elif key == ord("c"):
                sentence_tokens.clear()
    finally:
        detector.close()
        cap.release()
        cv2.destroyAllWindows()


def main() -> None:
    parser = argparse.ArgumentParser(description="Real-time webcam test for BISINDO MLP classifier.")
    parser.add_argument("--model", type=Path, default=MODEL_PKL)
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--no-mirror", action="store_true")
    args = parser.parse_args()
    run_realtime(model_path=args.model, camera_index=args.camera, mirror=not args.no_mirror)


if __name__ == "__main__":
    main()
