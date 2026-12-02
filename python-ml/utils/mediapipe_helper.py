"""Shared MediaPipe Hands detector & OpenCV overlay helpers."""

from __future__ import annotations

import cv2
import mediapipe as mp
import numpy as np

from config import (
    MAX_NUM_HANDS,
    MIN_DETECTION_CONFIDENCE,
    MIN_TRACKING_CONFIDENCE,
)

mp_hands = mp.solutions.hands
mp_drawing = mp.solutions.drawing_utils
mp_drawing_styles = mp.solutions.drawing_styles


def create_hands_detector(static_image_mode: bool = False) -> mp_hands.Hands:
    """Instantiate MediaPipe Hands with shared BISINDO confidence & 2-hand settings."""
    return mp_hands.Hands(
        static_image_mode=static_image_mode,
        max_num_hands=MAX_NUM_HANDS,
        min_detection_confidence=MIN_DETECTION_CONFIDENCE,
        min_tracking_confidence=MIN_TRACKING_CONFIDENCE,
    )


def process_bgr_frame(detector: mp_hands.Hands, frame_bgr: np.ndarray):
    """Run MediaPipe Hands on a BGR OpenCV image."""
    rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
    rgb.flags.writeable = False
    results = detector.process(rgb)
    rgb.flags.writeable = True
    return results


def draw_hand_skeletons(frame_bgr: np.ndarray, mp_results) -> None:
    """Draw detected hand skeletons and handedness badges onto an OpenCV frame."""
    if not mp_results or not mp_results.multi_hand_landmarks:
        return
    h, w = frame_bgr.shape[:2]
    for idx, hand_lms in enumerate(mp_results.multi_hand_landmarks[:MAX_NUM_HANDS]):
        mp_drawing.draw_landmarks(
            frame_bgr,
            hand_lms,
            mp_hands.HAND_CONNECTIONS,
            mp_drawing_styles.get_default_hand_landmarks_style(),
            mp_drawing_styles.get_default_hand_connections_style(),
        )
        wrist = hand_lms.landmark[0]
        label = "Hand"
        if mp_results.multi_handedness and idx < len(mp_results.multi_handedness):
            label = mp_results.multi_handedness[idx].classification[0].label
        px, py = int(wrist.x * w), max(24, int(wrist.y * h) - 10)
        cv2.putText(
            frame_bgr,
            label,
            (px, py),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (0, 229, 255),
            2,
            cv2.LINE_AA,
        )


def draw_roi_guide_box(frame_bgr: np.ndarray, active_hands: int = 0) -> None:
    """Draw a centered Region-of-Interest (ROI) guide box on a 640x480 frame."""
    h, w = frame_bgr.shape[:2]
    margin_x = int(w * 0.14)
    margin_top = int(h * 0.10)
    margin_bottom = int(h * 0.12)
    x1, y1 = margin_x, margin_top
    x2, y2 = w - margin_x, h - margin_bottom
    color = (46, 204, 113) if active_hands > 0 else (241, 196, 15)
    cv2.rectangle(frame_bgr, (x1, y1), (x2, y2), color, 2)
    cv2.putText(
        frame_bgr,
        "ROI AREA TANGAN (0.5m - 1.5m)",
        (x1 + 8, y1 - 8),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.5,
        color,
        1,
        cv2.LINE_AA,
    )
