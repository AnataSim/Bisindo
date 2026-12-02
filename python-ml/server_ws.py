"""FastAPI WebSocket bridge for testing BISINDO translation from Expo Go.

Endpoint: ``ws://0.0.0.0:8000/ws/predict``
Accepts binary JPEG frames or JSON ``{"image": "<base64>", "mirror": false}``.
Implements smart frame-dropping so stale queued frames never accumulate lag.
"""

from __future__ import annotations

import asyncio
import base64
import json
import time
from contextlib import asynccontextmanager

import cv2
import joblib
import numpy as np
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from config import CLASSES, MODEL_PKL
from utils.landmark_normalizer import extract_mediapipe_hands, normalize_hands
from utils.mediapipe_helper import create_hands_detector, process_bgr_frame

_model_state: dict[str, object] = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not MODEL_PKL.exists():
        raise RuntimeError(
            f"Trained model not found at {MODEL_PKL}. "
            "Run `python 3_train_mlp_model.py --demo-synthetic` before starting server_ws.py."
        )
    bundle = joblib.load(MODEL_PKL)
    _model_state["pipeline"] = bundle["pipeline"]
    _model_state["classes"] = bundle["classes"]
    yield
    _model_state.clear()


app = FastAPI(title="BISINDO Edge Translator WebSocket Bridge", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict[str, object]:
    classes = _model_state.get("classes", CLASSES)
    return {
        "status": "ok",
        "model_loaded": "pipeline" in _model_state,
        "num_classes": len(classes),
    }


# ── Offline asset download endpoints ──────────────────────────────────────

_ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"
_MEDIAPIPE_ASSET = Path(__file__).resolve().parent.parent / "mobile-expo" / "assets" / "hand_landmarker.task"
_MEDIAPIPE_FALLBACK = Path(__file__).resolve().parent / "hand_landmarker.task"


@app.get("/download/manifest")
async def download_manifest() -> dict:
    """Return list of files available for offline download."""
    files = []
    weights_path = _ARTIFACTS_DIR / "bisindo_mlp_weights.json"
    if weights_path.exists():
        files.append({
            "name": "BISINDO MLP Weights",
            "filename": "bisindo_mlp_weights.json",
            "endpoint": "/download/mlp-weights",
            "size_bytes": weights_path.stat().st_size,
        })

    mp_path = _MEDIAPIPE_ASSET if _MEDIAPIPE_ASSET.exists() else _MEDIAPIPE_FALLBACK
    if mp_path.exists():
        files.append({
            "name": "MediaPipe Hand Landmarker",
            "filename": "hand_landmarker.task",
            "endpoint": "/download/hand-landmarker",
            "size_bytes": mp_path.stat().st_size,
        })

    return {"files": files}


@app.get("/download/mlp-weights")
async def download_mlp_weights():
    """Serve bisindo_mlp_weights.json for the mobile app."""
    path = _ARTIFACTS_DIR / "bisindo_mlp_weights.json"
    if not path.exists():
        return {"error": "bisindo_mlp_weights.json not found. Run 3_train_mlp_model.py first."}
    return FileResponse(path, filename="bisindo_mlp_weights.json", media_type="application/json")


@app.get("/download/hand-landmarker")
async def download_hand_landmarker():
    """Serve hand_landmarker.task for MediaPipe offline inference."""
    for candidate in [_MEDIAPIPE_ASSET, _MEDIAPIPE_FALLBACK]:
        if candidate.exists():
            return FileResponse(
                candidate,
                filename="hand_landmarker.task",
                media_type="application/octet-stream",
            )
    return {
        "error": "hand_landmarker.task not found. Download it first — see assets/models/README_MEDIAPIPE.md",
    }


def _decode_payload_to_bgr(message: dict) -> tuple[np.ndarray | None, bool]:
    """Decode binary JPEG or base64 JSON payload into an OpenCV BGR image."""
    mirror = False
    raw_bytes: bytes | None = None

    if message.get("bytes") is not None:
        raw_bytes = message["bytes"]
    elif message.get("text") is not None:
        text = message["text"].strip()
        if text.startswith("{"):
            parsed = json.loads(text)
            mirror = bool(parsed.get("mirror", False))
            b64_str = parsed.get("image") or parsed.get("frame") or ""
        else:
            b64_str = text
        if "," in b64_str:
            b64_str = b64_str.split(",", 1)[1]
        if b64_str:
            raw_bytes = base64.b64decode(b64_str)

    if not raw_bytes:
        return None, mirror

    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is not None and mirror:
        img = cv2.flip(img, 1)
    return img, mirror


async def _receive_latest_message(websocket: WebSocket) -> dict:
    """Await one frame, then drain any already-buffered stale frames to keep only the newest."""
    latest = await websocket.receive()
    if latest.get("type") == "websocket.disconnect":
        raise WebSocketDisconnect()

    while True:
        try:
            nxt = await asyncio.wait_for(websocket.receive(), timeout=0.001)
            if nxt.get("type") == "websocket.disconnect":
                raise WebSocketDisconnect()
            latest = nxt
        except asyncio.TimeoutError:
            break
    return latest


@app.websocket("/ws/predict")
async def ws_predict(websocket: WebSocket) -> None:
    await websocket.accept()
    detector = create_hands_detector(static_image_mode=False)
    pipeline = _model_state["pipeline"]
    classes = _model_state["classes"]

    try:
        while True:
            message = await _receive_latest_message(websocket)
            t0 = time.perf_counter()

            frame_bgr, _ = _decode_payload_to_bgr(message)
            if frame_bgr is None:
                await websocket.send_json(
                    {
                        "label": None,
                        "confidence": 0.0,
                        "landmarks": [],
                        "handedness": [],
                        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
                        "hands_detected": 0,
                    }
                )
                continue

            results = process_bgr_frame(detector, frame_bgr)
            hands, handedness = extract_mediapipe_hands(results)

            label: str | None = None
            confidence = 0.0
            if hands:
                h_img, w_img = frame_bgr.shape[:2]
                aspect_ratio = (w_img / h_img) if h_img > 0 else 1.0
                vec = np.asarray(
                    [normalize_hands(hands, handedness, aspect_ratio=aspect_ratio)],
                    dtype=np.float64,
                )
                probs = pipeline.predict_proba(vec)[0]  # type: ignore[union-attr]
                best_idx = int(np.argmax(probs))
                label = str(classes[best_idx])  # type: ignore[index]
                confidence = float(probs[best_idx])

            latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            await websocket.send_json(
                {
                    "label": label,
                    "confidence": round(confidence, 4),
                    "landmarks": hands,
                    "handedness": handedness,
                    "latency_ms": latency_ms,
                    "hands_detected": len(hands),
                }
            )
    except WebSocketDisconnect:
        pass
    finally:
        detector.close()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server_ws:app", host="0.0.0.0", port=8000, reload=False)
