# BISINDO Edge Translator

**Edge Computer Vision untuk Penerjemahan BISINDO Real-Time: Rancangan Sistem Deteksi Gerakan Tangan Berbasis Sensor Kamera Mobile dan Python**

Real-time Indonesian Sign Language (**BISINDO**) translator supporting **26 Alphabets (A–Z)** and **10 Basic Greeting Words** (`Halo`, `Terima Kasih`, `Maaf`, `Tolong`, `Apa Kabar`, `Selamat Pagi`, `Sama-Sama`, `Nama`, `Ya`, `Tidak`) across **two-hand (42 landmarks / 84 features)** wrist-relative scale-normalized representations.

---

## Engineering Targets

| Metric | Target |
|---|---|
| Frame Rate | >= 24 FPS |
| Inference Latency | < 50 ms / frame |
| Model Test Accuracy | >= 85% |
| Camera Resolution | 640 x 480 px (with smart frame dropping & ROI guide) |
| Hand Tracking | Up to 2 hands (42 keypoints, distance invariant 0.5m–1.5m) |
| Anti-Flicker Smoothing | Confidence >= 0.75 + majority vote (4/6 frames) + 1200ms cooldown |
| Text-to-Speech | Toggleable Indonesian TTS (`expo-speech`, `id-ID`) |

---

## Monorepo Architecture

```text
bisindo-edge-translator/
├── README.md
├── python-ml/                          # Python CV + ML Training & Optional Local Bridge
│   ├── requirements.txt
│   ├── config.py                       # 36 classes, 84-dim feature spec, smoothing thresholds
│   ├── utils/
│   │   ├── landmark_normalizer.py      # 2-hand wrist-relative & scale normalization
│   │   └── mediapipe_helper.py         # Shared MediaPipe Hands + OpenCV HUD helpers
│   ├── data/
│   │   └── generate_synthetic_data.py  # 36-class synthetic skeleton generator
│   ├── tests/
│   │   ├── test_normalizer.py          # Unit tests for normalization invariants
│   │   ├── verify_parity.py            # Python <-> TypeScript parity assertion (< 1e-5)
│   │   └── verify_parity_ts.mjs
│   ├── 1_collect_custom_data.py        # OpenCV webcam landmark collector
│   ├── 2_extract_from_images.py        # Kaggle/image-folder landmark extractor
│   ├── 3_train_mlp_model.py            # Trains MLP, evaluates, exports .pkl & JSON weights
│   ├── 4_test_webcam_realtime.py       # Real-time OpenCV webcam tester with HUD
│   └── server_ws.py                    # FastAPI WebSocket bridge for Expo Go testing
│
└── mobile-expo/                        # React Native + Expo TypeScript App
    ├── app.json                        # VisionCamera + MediaPipe + Expo Camera plugins
    ├── babel.config.js                 # react-native-worklets-core/plugin
    ├── assets/models/
    │   ├── bisindo_mlp_weights.json    # Auto-synced lightweight MLP weights
    │   └── README_MEDIAPIPE.md         # Instructions to download hand_landmarker.task
    └── src/
        ├── ml/                         # normalizer.ts, mlpInference.ts, predictionSmoother.ts
        ├── services/                   # pythonWsClient.ts, ttsService.ts
        ├── components/                 # CameraEdgeView, CameraBridgeView, HUD, Overlay, BenchmarkModal
        └── screens/                    # TranslatorScreen, DictionaryScreen
```

---

## 1. Python ML Setup & Dataset Training

### Create Virtual Environment & Install Dependencies
```powershell
cd python-ml
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

> **macOS / Linux:**
> ```bash
> cd python-ml
> python3 -m venv .venv
> source .venv/bin/activate
> pip install -r requirements.txt
> ```

### Option A: Quick End-to-End Smoke Test (Synthetic Demo Dataset)
If `data/bisindo_landmarks.csv` does not exist yet, `--demo-synthetic` generates a structured 36-class synthetic landmark dataset, trains the `StandardScaler + MLPClassifier(128, 64)`, prints evaluation metrics, and exports `bisindo_mlp_weights.json` to both `python-ml/artifacts/` and `mobile-expo/assets/models/`:

```bash
python 3_train_mlp_model.py --demo-synthetic
```

### Option B: Import Real Kaggle BISINDO Dataset + Collect 10 Custom Greetings
1. **Extract BISINDO A–Z Images** (e.g., Kaggle `agungmrf/indonesian-sign-language-bisindo` or Achmad Noer A–Z):
   ```bash
   # From a local extracted image folder (<dataset>/<LABEL>/*.jpg):
   python 2_extract_from_images.py --input-dir /path/to/bisindo-dataset --overwrite

   # Or download directly via kagglehub (requires Kaggle API credentials):
   python 2_extract_from_images.py --kaggle-dataset agungmrf/indonesian-sign-language-bisindo --overwrite
   ```
   Horizontal flip augmentation is enabled by default (`--no-augment-flip` to disable).

2. **Collect 10 Basic Greeting Words via Webcam** (`Halo`, `Terima Kasih`, `Maaf`, `Tolong`, `Apa Kabar`, `Selamat Pagi`, `Sama-Sama`, `Nama`, `Ya`, `Tidak`):
   ```bash
   python 1_collect_custom_data.py --label "Halo" --samples 150
   ```
   Inside the webcam window:
   - Press `SPACE` for a 3-second countdown and capture 150 frames.
   - Press `[` / `]` to cycle through all 36 classes, or `N` to type a class name in the terminal.
   - Repeat with multiple team members at varied distances (`0.5m`–`1.5m`) so the dataset generalizes cleanly.

3. **Train & Sync Weights to Expo Mobile App:**
   ```bash
   python 3_train_mlp_model.py
   ```
   Ensure test accuracy reaches **>= 85%**. Weights are automatically copied to `mobile-expo/assets/models/bisindo_mlp_weights.json`.

4. **Test Real-Time on Laptop Webcam:**
   ```bash
   python 4_test_webcam_realtime.py
   ```

5. **Run Unit & Python-TypeScript Parity Tests:**
   ```bash
   python -m unittest discover -s tests -v
   python tests/verify_parity.py
   ```

---

## 2. Quick Mobile Testing with Expo Go (Mode 2: Python Bridge)

Use **Mode 2 (Python WS)** to test immediately on Android/iOS via **Expo Go** on the same Wi-Fi / mobile hotspot before creating a native Android build.

1. Start the FastAPI WebSocket bridge on your laptop (`python-ml/`):
   ```bash
   uvicorn server_ws:app --host 0.0.0.0 --port 8000
   ```
2. Find your laptop LAN IP (`ipconfig` on Windows / `ifconfig` on macOS/Linux), e.g. `192.168.1.15`.
3. Start Expo Metro bundler:
   ```bash
   cd mobile-expo
   npx expo start
   ```
4. Scan the QR code with **Expo Go**. The app automatically detects Expo Go and activates **Mode Python WS** without crashing. Enter `ws://<LAPTOP_IP>:8000/ws/predict` and tap **Hubungkan**.

---

## 3. Production 100% Offline Edge Build (Mode 1: VisionCamera + MediaPipe)

Mode 1 runs Google MediaPipe Hand Landmarker natively in Kotlin (`expo-vision-camera-v4-mediapipe`) and executes the MLP forward pass offline in TypeScript in `< 2 ms`.

1. Download `hand_landmarker.task` into `mobile-expo/assets/hand_landmarker.task` (see [README_MEDIAPIPE.md](mobile-expo/assets/models/README_MEDIAPIPE.md)):
   ```powershell
   cd mobile-expo
   Invoke-WebRequest -Uri "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" -OutFile "assets/hand_landmarker.task"
   ```
2. Run Expo Prebuild and build to Android via USB Debugging:
   ```bash
   npx expo prebuild --clean --platform android
   npx expo run:android
   ```
   Or build an EAS development/preview APK:
   ```bash
   npx eas build --profile development --platform android
   ```

---

## 4. Academic Testing & Benchmark Recording

Tap the **Uji** button in the top toolbar to record structured sessions for your final report:
- Tag **Respondent** (`R1`–`R5`), **Lighting** (`Terang` / `Standar` / `Redup`), and **Background** (`Polos` / `Ramai`).
- Captures real-time average FPS, mean/min/max/p95 inference latency (ms), committed gesture history, and stability rate (%).
- Export results directly as **CSV** or **JSON** for report tables and analysis.
