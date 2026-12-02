# MediaPipe Hand Landmarker Model Asset (`hand_landmarker.task`)

For **Mode 1: Edge Offline** (`react-native-vision-camera` + `expo-vision-camera-v4-mediapipe`), the Android native prebuild copies `hand_landmarker.task` into `android/app/src/main/assets/`.

`expo-vision-camera-v4-mediapipe` searches for `hand_landmarker.task` in this priority order:
1. `./assets/hand_landmarker.task` (recommended explicit override inside `mobile-expo/assets/`)
2. `./hand_landmarker.task`
3. `./node_modules/expo-vision-camera-v4-mediapipe/hand_landmarker.task` (bundled fallback)

## Download Official Google MediaPipe Asset

Run from `mobile-expo/`:

### PowerShell (Windows)
```powershell
Invoke-WebRequest -Uri "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" -OutFile "assets/hand_landmarker.task"
```

### macOS / Linux (curl)
```bash
curl -L -o assets/hand_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
```

Then rebuild the native Android project:
```bash
npx expo prebuild --clean --platform android
npx expo run:android
```
