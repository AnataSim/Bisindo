/**
 * Safe runtime capability checks so Expo Go automatically falls back to
 * Mode 2 (Python Bridge) without evaluating VisionCamera's native module guard.
 */

import { NativeModules, Platform } from 'react-native';

export function isNativeVisionCameraAvailable(): boolean {
  if (Platform.OS === 'web') {
    return false;
  }
  return NativeModules?.CameraView != null;
}

/**
 * Derive ws://<METRO_HOST_IP>:8000/ws/predict automatically from the Expo/Metro
 * bundle URL so phones on the same Wi-Fi don't need to retype the laptop IP.
 */
export function getDefaultPythonWsUrl(port = 8000): string {
  const fallback = `ws://192.168.1.10:${port}/ws/predict`;
  try {
    const scriptUrl: unknown = NativeModules?.SourceCode?.getConstants?.()?.scriptURL;
    if (typeof scriptUrl === 'string' && scriptUrl.includes('://')) {
      const match = scriptUrl.match(/^https?:\/\/([^/:?#]+)(?::\d+)?/i);
      const host = match?.[1];
      if (host && host !== 'localhost' && host !== '127.0.0.1') {
        return `ws://${host}:${port}/ws/predict`;
      }
    }

    const expGlobal = (globalThis as { expo?: { modules?: { ExponentConstants?: Record<string, unknown> } } })
      ?.expo?.modules?.ExponentConstants;
    const manifest = expGlobal?.manifest as
      | { extra?: { expoGo?: { debuggerHost?: string }; expoClient?: { hostUri?: string } } }
      | undefined;
    const hostUri =
      manifest?.extra?.expoGo?.debuggerHost ?? manifest?.extra?.expoClient?.hostUri;
    if (typeof hostUri === 'string' && hostUri.length > 0) {
      const host = hostUri.split(':')[0];
      if (host && host !== 'localhost' && host !== '127.0.0.1') {
        return `ws://${host}:${port}/ws/predict`;
      }
    }
  } catch {
    // Fallback below
  }
  return fallback;
}
