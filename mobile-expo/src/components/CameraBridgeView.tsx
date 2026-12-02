/**
 * Mode 2: Local Python Bridge Camera View (Expo Go Compatible)
 * Uses expo-camera with smart frame dropping: captures the next low-quality 4:3
 * JPEG frame ONLY after the previous WebSocket prediction response arrives.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { PythonWsClient } from '../services/pythonWsClient';
import type { PredictionResult } from '../types/bisindo';

interface CameraBridgeViewProps {
  cameraFacing: 'front' | 'back';
  isActive: boolean;
  wsUrl: string;
  showWsConfig: boolean;
  onChangeWsUrl: (nextUrl: string) => void;
  onStatusChange?: (connected: boolean) => void;
  onResult: (result: PredictionResult, fps: number, isConnected: boolean, dropped: number) => void;
}

export const CameraBridgeView: React.FC<CameraBridgeViewProps> = ({
  cameraFacing,
  isActive,
  wsUrl,
  showWsConfig,
  onChangeWsUrl,
  onStatusChange,
  onResult,
}) => {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [pictureSize, setPictureSize] = useState<string | undefined>(undefined);
  const [isConnected, setIsConnected] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>('Siap terhubung ke server Python');
  const [urlDraft, setUrlDraft] = useState(wsUrl);

  const capturingRef = useRef(false);
  const manualDisconnectRef = useRef(false);
  const lastRespTsRef = useRef<number>(Date.now());
  const fpsEmaRef = useRef<number>(0);

  const clientRef = useRef<PythonWsClient | null>(null);

  if (!clientRef.current) {
    clientRef.current = new PythonWsClient({
      onStatusChange: (connected, error) => {
        setIsConnected(connected);
        onStatusChange?.(connected);
        if (error) {
          setStatusMessage(error);
        } else {
          setStatusMessage(connected ? 'Terhubung ke Python WS' : 'Terputus dari Python WS');
        }
      },
      onPrediction: (resp, roundTripMs) => {
        const now = Date.now();
        const dt = Math.max(0.001, (now - lastRespTsRef.current) / 1000);
        lastRespTsRef.current = now;
        const instFps = Math.min(60, 1 / dt);
        fpsEmaRef.current =
          fpsEmaRef.current === 0 ? instFps : 0.8 * fpsEmaRef.current + 0.2 * instFps;

        onResult(
          {
            label: resp.label,
            confidence: resp.confidence ?? 0,
            latencyMs: resp.latency_ms > 0 ? resp.latency_ms : roundTripMs,
            handsDetected: resp.hands_detected ?? resp.landmarks?.length ?? 0,
            landmarks: resp.landmarks ?? [],
            handedness: resp.handedness ?? [],
            source: 'bridge',
          },
          fpsEmaRef.current,
          true,
          clientRef.current?.droppedCount ?? 0
        );
      },
    });
  }

  useEffect(() => {
    setUrlDraft(wsUrl);
  }, [wsUrl]);

  useEffect(() => {
    if (!permission?.granted) {
      requestPermission().catch(() => undefined);
    }
  }, [permission?.granted, requestPermission]);

  useEffect(() => {
    const client = clientRef.current;
    return () => {
      client?.disconnect();
    };
  }, []);

  const handleCameraReady = useCallback(async () => {
    setIsReady(true);
    try {
      const sizes = await cameraRef.current?.getAvailablePictureSizesAsync();
      if (sizes && sizes.length > 0) {
        const parsed = sizes
          .map((raw) => {
            const [w, h] = raw.split('x').map(Number);
            return { raw, w, h, area: w * h };
          })
          .filter((item) => Number.isFinite(item.area) && item.w >= 320 && item.h >= 240);

        const exact = parsed.find((item) => item.raw === '640x480');
        if (exact) {
          setPictureSize(exact.raw);
        } else if (parsed.length > 0) {
          parsed.sort((a, b) => Math.abs(a.area - 640 * 480) - Math.abs(b.area - 640 * 480));
          setPictureSize(parsed[0].raw);
        }
      }
    } catch {
      // Fallback to default camera ratio
    }
  }, []);

  useEffect(() => {
    const client = clientRef.current;
    if (!client || !isActive || !isReady || !permission?.granted) return;
    if (!manualDisconnectRef.current && !client.isConnected) {
      client.connect(wsUrl);
    }
  }, [isActive, isReady, permission?.granted, wsUrl]);

  useEffect(() => {
    if (!isActive || !isReady || !isConnected || !permission?.granted) {
      return;
    }

    const timer = setInterval(async () => {
      const client = clientRef.current;
      const cam = cameraRef.current;
      if (!client || !cam || capturingRef.current) return;
      if (!client.isConnected || client.isBusy) return;

      capturingRef.current = true;
      try {
        const photo = await cam.takePictureAsync({
          quality: 0.28,
          base64: true,
          shutterSound: false,
        });
        if (photo?.base64) {
          // CameraView mirror={cameraFacing === 'front'} already mirrors front photos natively
          client.sendBase64Frame(photo.base64, false);
        }
      } catch {
        // Ignore transient capture interruptions during camera switch
      } finally {
        capturingRef.current = false;
      }
    }, 35);

    return () => {
      clearInterval(timer);
    };
  }, [cameraFacing, isActive, isConnected, isReady, permission?.granted]);

  const handleToggleConnection = () => {
    const client = clientRef.current;
    if (!client) return;
    if (isConnected) {
      manualDisconnectRef.current = true;
      client.disconnect();
    } else {
      manualDisconnectRef.current = false;
      onChangeWsUrl(urlDraft);
      client.connect(urlDraft);
    }
  };

  if (!permission?.granted) {
    return (
      <View style={styles.permissionCard}>
        <Text style={styles.permissionTitle}>Izin Kamera Diperlukan</Text>
        <Text style={styles.permissionText}>
          Mode Python Bridge membutuhkan akses kamera untuk mengirim frame 640x480 ke server.
        </Text>
        <TouchableOpacity
          style={styles.connectBtn}
          onPress={() => {
            requestPermission().catch(() => undefined);
          }}
        >
          <Text style={styles.connectBtnText}>Izinkan Kamera</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={cameraFacing}
        mirror={cameraFacing === 'front'}
        animateShutter={false}
        ratio="4:3"
        pictureSize={pictureSize}
        onCameraReady={handleCameraReady}
      />

      {/* Server IP Connection Bar (visible when disconnected or toggled via lamp) */}
      {showWsConfig || !isConnected ? (
        <>
          <View style={styles.wsBar}>
            <TextInput
              style={styles.wsInput}
              value={urlDraft}
              onChangeText={setUrlDraft}
              placeholder="ws://192.168.1.10:8000/ws/predict"
              placeholderTextColor="#64748B"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={[styles.connectBtn, isConnected && styles.disconnectBtn]}
              onPress={handleToggleConnection}
              activeOpacity={0.8}
            >
              <Text style={styles.connectBtnText}>
                {isConnected ? 'Putus' : 'Hubungkan'}
              </Text>
            </TouchableOpacity>
          </View>

          {!isConnected ? (
            <View style={styles.statusToast}>
              <Text style={styles.statusToastText}>{statusMessage}</Text>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  permissionCard: {
    flex: 1,
    backgroundColor: '#090D16',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  permissionTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
  },
  permissionText: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  wsBar: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    backgroundColor: 'rgba(9, 13, 22, 0.88)',
    borderRadius: 12,
    padding: 6,
    gap: 8,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
  },
  wsInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  connectBtn: {
    backgroundColor: '#0284C7',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9,
  },
  disconnectBtn: {
    backgroundColor: '#DC2626',
  },
  connectBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  statusToast: {
    position: 'absolute',
    bottom: 66,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#334155',
  },
  statusToastText: {
    color: '#FBBF24',
    fontSize: 11,
    fontWeight: '700',
  },
});
