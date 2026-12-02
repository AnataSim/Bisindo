/**
 * Main Real-Time Translator Screen:
 * - Minimalist top toolbar: Connection Lamp (green=connected / red=DC) on left,
 *   and icon toggles (Flip Camera, Skeleton, TTS) on right.
 * - Full-bleed Camera Preview with centered ROI box & hand skeletons.
 * - Vertical right-side Telemetry HUD positioned directly above TranslationBar.
 * - Bottom TranslationBar with Space & Backspace icons inside the sentence box.
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import rawWeightsJson from '../../assets/models/bisindo_mlp_weights.json';
import { CameraBridgeView } from '../components/CameraBridgeView';
import { CameraEdgeView } from '../components/CameraEdgeView';
import { HandSkeletonOverlay } from '../components/HandSkeletonOverlay';
import { CameraFlipIcon, SkeletonHandIcon, SpeakerIcon } from '../components/Icons';
import { OfflineDownloadButton } from '../components/OfflineDownloadButton';
import { TelemetryHUD } from '../components/TelemetryHUD';
import { TranslationBar } from '../components/TranslationBar';
import { MlpInferenceEngine } from '../ml/mlpInference';
import { PredictionSmoother } from '../ml/predictionSmoother';
import { ttsService } from '../services/ttsService';
import type {
  EdgeMode,
  HandLandmark,
  MlpWeightsModel,
  PredictionResult,
  TelemetryMetrics,
} from '../types/bisindo';
import { getDefaultPythonWsUrl, isNativeVisionCameraAvailable } from '../utils/nativeRuntime';

interface TranslatorScreenProps {
  isFocused: boolean;
}

export const TranslatorScreen: React.FC<TranslatorScreenProps> = ({ isFocused }) => {
  const nativeEdgeSupported = useMemo(() => isNativeVisionCameraAvailable(), []);
  const mlpEngine = useMemo(
    () => new MlpInferenceEngine(rawWeightsJson as unknown as MlpWeightsModel),
    []
  );
  const smootherRef = useRef<PredictionSmoother>(
    new PredictionSmoother(
      nativeEdgeSupported
        ? {
            windowSize: 4,
            minVotes: 3,
            confidenceThreshold: 0.72,
            cooldownMs: 800,
          }
        : {
            windowSize: 3,
            minVotes: 2,
            confidenceThreshold: 0.65,
            cooldownMs: 700,
          }
    )
  );

  const [mode, setMode] = useState<EdgeMode>(nativeEdgeSupported ? 'edge' : 'bridge');
  const [cameraFacing, setCameraFacing] = useState<'front' | 'back'>('front');
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [wsUrl, setWsUrl] = useState(() => getDefaultPythonWsUrl());
  const [showWsConfig, setShowWsConfig] = useState(false);
  const [isWsConnected, setIsWsConnected] = useState(false);

  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const [landmarks, setLandmarks] = useState<HandLandmark[][]>([]);
  const [handedness, setHandedness] = useState<string[]>([]);
  const [rawLabel, setRawLabel] = useState<string | null>(null);
  const [stableLabel, setStableLabel] = useState<string | null>(null);
  const [voteInfo, setVoteInfo] = useState({ voteCount: 0, windowSize: 6 });
  const [tokens, setTokens] = useState<string[]>([]);

  const [telemetry, setTelemetry] = useState<TelemetryMetrics>({
    fps: 0,
    latencyMs: 0,
    confidence: 0,
    handsDetected: 0,
    activeMode: nativeEdgeSupported ? 'edge' : 'bridge',
    isNativeEdgeAvailable: nativeEdgeSupported,
    isConnected: nativeEdgeSupported,
  });

  const appendCommittedToken = useCallback(
    (token: string) => {
      setTokens((prev) => [...prev, token]);
      if (autoSpeak) {
        ttsService.speak(token).catch(() => undefined);
      }
    },
    [autoSpeak]
  );

  const handlePredictionFrame = useCallback(
    (
      result: PredictionResult,
      fps: number,
      connected = true,
      droppedFrames = 0
    ) => {
      setLandmarks(result.landmarks);
      setHandedness(result.handedness);
      setRawLabel(result.label);

      const smoothed = smootherRef.current.push(result.label, result.confidence);
      setStableLabel(smoothed.stableLabel);
      setVoteInfo({ voteCount: smoothed.voteCount, windowSize: smoothed.windowSize });

      if (smoothed.committedToken) {
        appendCommittedToken(smoothed.committedToken);
      }

      setTelemetry({
        fps,
        latencyMs: result.latencyMs,
        confidence: result.confidence,
        handsDetected: result.handsDetected,
        activeMode: result.source,
        isNativeEdgeAvailable: nativeEdgeSupported,
        delegateLabel: result.delegates?.HandLandmarker,
        isConnected: connected,
        droppedFrames,
      });
    },
    [appendCommittedToken, nativeEdgeSupported]
  );

  const handleFallbackToBridge = useCallback(() => {
    smootherRef.current.reset();
    setMode('bridge');
    setTelemetry((prev) => ({ ...prev, activeMode: 'bridge', isConnected: isWsConnected }));
  }, [isWsConnected]);

  const handlePreviewLayout = (evt: LayoutChangeEvent) => {
    const { width, height } = evt.nativeEvent.layout;
    setPreviewSize({ width, height });
  };

  const sentence = useMemo(() => {
    let out = '';
    for (const tok of tokens) {
      if (tok === ' ') {
        if (out.length > 0 && !out.endsWith(' ')) out += ' ';
      } else if (tok.length === 1 && out.length > 0 && !out.endsWith(' ')) {
        const lastSpace = out.lastIndexOf(' ');
        const lastWord = lastSpace === -1 ? out : out.slice(lastSpace + 1);
        out += lastWord.length <= 12 && /^[A-Z]+$/.test(lastWord) ? tok : ` ${tok}`;
      } else {
        out += out.length === 0 || out.endsWith(' ') ? tok : ` ${tok}`;
      }
    }
    return out;
  }, [tokens]);

  const lampConnected = mode === 'edge' ? true : isWsConnected;
  const wsBarVisible = mode === 'bridge' && (showWsConfig || !isWsConnected);

  return (
    <View style={styles.root}>
      {/* Compact Top Toolbar: Connection Lamp (left) + Icon Toggles (right) */}
      <View style={styles.toolbar}>
        <TouchableOpacity
          style={[styles.lampPill, lampConnected ? styles.lampPillOk : styles.lampPillDc]}
          onPress={() => {
            if (mode === 'bridge') setShowWsConfig((v) => !v);
          }}
          activeOpacity={0.75}
        >
          <View
            style={[
              styles.lampDot,
              lampConnected ? styles.lampDotOk : styles.lampDotDc,
            ]}
          />
          <Text style={[styles.lampText, lampConnected ? styles.lampTextOk : styles.lampTextDc]}>
            {lampConnected ? 'Terhubung' : 'DC'}
          </Text>
        </TouchableOpacity>

        <View style={styles.quickToggles}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setCameraFacing((f) => (f === 'front' ? 'back' : 'front'))}
            activeOpacity={0.75}
            accessibilityLabel="Ganti Kamera"
          >
            <CameraFlipIcon size={20} color="#F8FAFC" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.iconBtn, showSkeleton && styles.iconBtnOn]}
            onPress={() => setShowSkeleton((s) => !s)}
            activeOpacity={0.75}
            accessibilityLabel="Toggle Skeleton"
          >
            <SkeletonHandIcon size={20} color={showSkeleton ? '#4ADE80' : '#94A3B8'} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.iconBtn, autoSpeak && styles.iconBtnOn]}
            onPress={() => setAutoSpeak((v) => !v)}
            activeOpacity={0.75}
            accessibilityLabel="Toggle TTS"
          >
            <SpeakerIcon
              size={20}
              color={autoSpeak ? '#4ADE80' : '#94A3B8'}
              muted={!autoSpeak}
            />
          </TouchableOpacity>

          {/* Offline Model Download — pojok kanan atas */}
          <OfflineDownloadButton wsUrl={wsUrl} />
        </View>
      </View>

      {/* Camera Preview + ROI/Skeleton Overlay + Vertical Right Telemetry HUD */}
      <View style={styles.cameraStage} onLayout={handlePreviewLayout}>
        {mode === 'edge' ? (
          <CameraEdgeView
            cameraFacing={cameraFacing}
            isActive={isFocused && mode === 'edge'}
            mlpEngine={mlpEngine}
            onResult={(res, fps) => handlePredictionFrame(res, fps, true, 0)}
            onFallbackToBridge={handleFallbackToBridge}
          />
        ) : (
          <CameraBridgeView
            cameraFacing={cameraFacing}
            isActive={isFocused && mode === 'bridge'}
            wsUrl={wsUrl}
            showWsConfig={showWsConfig}
            onChangeWsUrl={setWsUrl}
            onStatusChange={(connected) => {
              setIsWsConnected(connected);
              setTelemetry((prev) => ({ ...prev, isConnected: connected }));
            }}
            onResult={handlePredictionFrame}
          />
        )}

        <HandSkeletonOverlay
          landmarks={landmarks}
          handedness={handedness}
          width={previewSize.width}
          height={previewSize.height}
          showSkeleton={showSkeleton}
          mirrored={cameraFacing === 'front' && mode === 'edge'}
        />

        {/* Vertical Telemetry Text stacked on the right, directly above TranslationBar */}
        <View style={[styles.hudWrap, wsBarVisible && styles.hudWrapRaised]}>
          <TelemetryHUD metrics={telemetry} />
        </View>
      </View>

      {/* Bottom Translation Panel */}
      <TranslationBar
        stableLabel={stableLabel}
        rawLabel={rawLabel}
        confidence={telemetry.confidence}
        voteCount={voteInfo.voteCount}
        windowSize={voteInfo.windowSize}
        sentence={sentence}
        autoSpeak={autoSpeak}
        onAddSpace={() => setTokens((prev) => [...prev, ' '])}
        onBackspace={() => setTokens((prev) => prev.slice(0, -1))}
        onClear={() => {
          setTokens([]);
          smootherRef.current.reset();
        }}
        onSpeak={() => {
          ttsService.speak(sentence).catch(() => undefined);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#090D16',
    borderBottomWidth: 1,
    borderColor: '#1E293B',
  },
  lampPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  lampPillOk: {
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderColor: 'rgba(34, 197, 94, 0.45)',
  },
  lampPillDc: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(239, 68, 68, 0.5)',
  },
  lampDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
  },
  lampDotOk: {
    backgroundColor: '#22C55E',
    shadowColor: '#22C55E',
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 4,
  },
  lampDotDc: {
    backgroundColor: '#EF4444',
    shadowColor: '#EF4444',
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 4,
  },
  lampText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  lampTextOk: {
    color: '#4ADE80',
  },
  lampTextDc: {
    color: '#FCA5A5',
  },
  quickToggles: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 40,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnOn: {
    borderColor: '#22C55E',
    backgroundColor: 'rgba(34, 197, 94, 0.16)',
  },
  cameraStage: {
    flex: 1,
    backgroundColor: '#020617',
    overflow: 'hidden',
    position: 'relative',
  },
  hudWrap: {
    position: 'absolute',
    right: 10,
    bottom: 10,
  },
  hudWrapRaised: {
    bottom: 68,
  },
});
