/**
 * Mode 1: Edge Offline Camera View
 * Uses react-native-vision-camera (v4) at 640x480 / 30 FPS paired with
 * expo-vision-camera-v4-mediapipe (numHands=2) and pure-TypeScript MLP inference.
 *
 * Safely guards native module loading so running inside Expo Go never crashes.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type {
  Camera as VisionCameraType,
  Frame,
  FrameProcessorPlugin,
  ReadonlyFrameProcessor,
} from 'react-native-vision-camera';
import type { HandDetectionResult } from 'expo-vision-camera-v4-mediapipe';
import type { MlpInferenceEngine } from '../ml/mlpInference';
import { extractHandednessLabel, normalizeHands } from '../ml/normalizer';
import type { PredictionResult } from '../types/bisindo';
import { isNativeVisionCameraAvailable } from '../utils/nativeRuntime';

interface CameraEdgeViewProps {
  cameraFacing: 'front' | 'back';
  isActive: boolean;
  mlpEngine: MlpInferenceEngine;
  onResult: (result: PredictionResult, fps: number) => void;
  onFallbackToBridge: (reason: string) => void;
}

interface VisionCameraBindings {
  Camera: typeof VisionCameraType;
  useCameraDevice: typeof import('react-native-vision-camera').useCameraDevice;
  useCameraFormat: typeof import('react-native-vision-camera').useCameraFormat;
  useCameraPermission: typeof import('react-native-vision-camera').useCameraPermission;
  useFrameProcessor: typeof import('react-native-vision-camera').useFrameProcessor;
  VisionCameraProxy: typeof import('react-native-vision-camera').VisionCameraProxy;
  Worklets: typeof import('react-native-worklets-core').Worklets;
}

function loadNativeBindings(): VisionCameraBindings | null {
  if (!isNativeVisionCameraAvailable()) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const vc = require('react-native-vision-camera');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const wc = require('react-native-worklets-core');
    if (!vc?.Camera || !vc?.useFrameProcessor || !wc?.Worklets?.createRunOnJS) {
      return null;
    }
    return {
      Camera: vc.Camera,
      useCameraDevice: vc.useCameraDevice,
      useCameraFormat: vc.useCameraFormat,
      useCameraPermission: vc.useCameraPermission,
      useFrameProcessor: vc.useFrameProcessor,
      VisionCameraProxy: vc.VisionCameraProxy,
      Worklets: wc.Worklets,
    };
  } catch {
    return null;
  }
}

interface NativeRunnerProps extends CameraEdgeViewProps {
  bindings: VisionCameraBindings;
}

const NativeEdgeCameraRunner: React.FC<NativeRunnerProps> = ({
  bindings,
  cameraFacing,
  isActive,
  mlpEngine,
  onResult,
  onFallbackToBridge,
}) => {
  const {
    Camera,
    useCameraDevice,
    useCameraFormat,
    useCameraPermission,
    useFrameProcessor,
    VisionCameraProxy,
    Worklets,
  } = bindings;

  const device = useCameraDevice(cameraFacing);
  const format = useCameraFormat(device, [
    { videoResolution: { width: 640, height: 480 } },
    { fps: 30 },
  ]);
  const { hasPermission, requestPermission } = useCameraPermission();
  const [pluginError, setPluginError] = useState<string | null>(null);

  const lastTimestampRef = useRef<number>(Date.now());
  const fpsEmaRef = useRef<number>(0);

  const handLandmarkerPlugin = useMemo<FrameProcessorPlugin | undefined>(() => {
    try {
      return VisionCameraProxy?.initFrameProcessorPlugin?.('handLandmarker', {});
    } catch {
      return undefined;
    }
  }, [VisionCameraProxy]);

  useEffect(() => {
    if (!hasPermission) {
      requestPermission().catch(() => undefined);
    }
  }, [hasPermission, requestPermission]);

  const handleDetectionOnJs = useMemo(
    () =>
      Worklets.createRunOnJS((raw: HandDetectionResult, nativeElapsedMs: number) => {
        if (raw?.error) {
          setPluginError(raw.error);
          return;
        }
        setPluginError(null);

        const nowMs = Date.now();
        const dtSec = Math.max(0.001, (nowMs - lastTimestampRef.current) / 1000);
        lastTimestampRef.current = nowMs;
        const instFps = Math.min(60, 1 / dtSec);
        fpsEmaRef.current =
          fpsEmaRef.current === 0 ? instFps : 0.85 * fpsEmaRef.current + 0.15 * instFps;

        const hands = raw?.hands ?? [];
        const rawHandedness = raw?.handedness ?? [];
        const mirrorX = cameraFacing === 'front';
        const aspectRatio =
          raw?.imageWidth && raw?.imageHeight && raw.imageHeight > 0
            ? raw.imageWidth / raw.imageHeight
            : 1.0;

        const tJs0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        let label: string | null = null;
        let confidence = 0;
        let probabilities: number[] | undefined;

        if (hands.length > 0) {
          const features = normalizeHands(hands, rawHandedness, mirrorX, aspectRatio);
          const pred = mlpEngine.predict(features);
          label = pred.label;
          confidence = pred.confidence;
          probabilities = pred.probabilities;
        }
        const jsElapsedMs =
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - tJs0;

        onResult(
          {
            label,
            confidence,
            probabilities,
            latencyMs: Math.max(0.1, nativeElapsedMs + jsElapsedMs),
            handsDetected: hands.length,
            landmarks: hands,
            handedness: rawHandedness.map((entry) => extractHandednessLabel(entry, mirrorX)),
            source: 'edge',
            delegates: raw?.delegates,
          },
          fpsEmaRef.current
        );
      }),
    [Worklets, cameraFacing, mlpEngine, onResult]
  );

  const frameProcessor: ReadonlyFrameProcessor = useFrameProcessor(
    (frame: Frame) => {
      'worklet';
      const t0 = Date.now();
      let result: HandDetectionResult | undefined;

      if (handLandmarkerPlugin != null) {
        result = handLandmarkerPlugin.call(frame) as unknown as HandDetectionResult;
      } else if (
        typeof globalThis !== 'undefined' &&
        typeof (globalThis as Record<string, unknown>).detectHandLandmarks === 'function'
      ) {
        const fn = (globalThis as Record<string, unknown>).detectHandLandmarks as (
          f: Frame
        ) => HandDetectionResult;
        result = fn(frame);
      }

      if (result) {
        const nativeMs = Math.max(0, Date.now() - t0);
        handleDetectionOnJs(result, nativeMs);
      }
    },
    [handLandmarkerPlugin, handleDetectionOnJs]
  );

  if (!hasPermission) {
    return (
      <View style={styles.fallbackCard}>
        <Text style={styles.fallbackTitle}>Izin Kamera Diperlukan</Text>
        <Text style={styles.fallbackText}>
          Aktifkan izin kamera untuk menjalankan MediaPipe Edge Offline.
        </Text>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => {
            requestPermission().catch(() => undefined);
          }}
        >
          <Text style={styles.primaryBtnText}>Berikan Izin Kamera</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.fallbackCard}>
        <ActivityIndicator color="#38BDF8" size="large" />
        <Text style={styles.fallbackText}>Memuat perangkat kamera...</Text>
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        format={format}
        fps={30}
        isActive={isActive}
        pixelFormat="rgb"
        frameProcessor={frameProcessor}
      />
      {pluginError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>MediaPipe Plugin: {pluginError}</Text>
          <TouchableOpacity onPress={() => onFallbackToBridge(pluginError)}>
            <Text style={styles.switchLink}>Pindah ke Mode Python WS</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

export const CameraEdgeView: React.FC<CameraEdgeViewProps> = (props) => {
  const bindings = useMemo(() => loadNativeBindings(), []);

  if (!bindings) {
    return (
      <View style={styles.fallbackCard}>
        <Text style={styles.fallbackTitle}>Mode Edge Native Tidak Tersedia</Text>
        <Text style={styles.fallbackText}>
          Modul native VisionCamera + MediaPipe tidak terpasang di runtime ini (mis. Expo Go).
          Gunakan Mode Python WS untuk pengujian cepat, atau build APK via{' '}
          <Text style={styles.codeText}>npx expo run:android</Text>.
        </Text>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() =>
            props.onFallbackToBridge('Native VisionCamera tidak tersedia di Expo Go')
          }
        >
          <Text style={styles.primaryBtnText}>Aktifkan Mode Python Bridge</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return <NativeEdgeCameraRunner {...props} bindings={bindings} />;
};

const styles = StyleSheet.create({
  fallbackCard: {
    flex: 1,
    backgroundColor: '#090D16',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  fallbackTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  fallbackText: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  codeText: {
    color: '#38BDF8',
    fontWeight: '700',
  },
  primaryBtn: {
    backgroundColor: '#0284C7',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  errorBanner: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(127, 29, 29, 0.9)',
    borderRadius: 12,
    padding: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorBannerText: {
    color: '#FEE2E2',
    fontSize: 11,
    flex: 1,
  },
  switchLink: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 8,
  },
});
