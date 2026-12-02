/**
 * WebSocket client for Local Python Bridge Mode (ws://<LAPTOP_IP>:8000/ws/predict).
 * Implements smart frame dropping: refuses to send a new JPEG frame while the previous
 * request is still in-flight so latency never queues up.
 */

import type { HandLandmark } from '../types/bisindo';

export interface WsServerResponse {
  label: string | null;
  confidence: number;
  landmarks: HandLandmark[][];
  handedness: string[];
  latency_ms: number;
  hands_detected: number;
}

export interface PythonWsCallbacks {
  onPrediction: (response: WsServerResponse, roundTripMs: number) => void;
  onStatusChange?: (connected: boolean, error?: string) => void;
}

export class PythonWsClient {
  private ws: WebSocket | null = null;
  private inFlight = false;
  private inFlightStartedAt = 0;
  private lastSendAt = 0;
  private droppedFrames = 0;
  private callbacks: PythonWsCallbacks;
  private url = '';
  private readonly requestTimeoutMs = 2500;

  constructor(callbacks: PythonWsCallbacks) {
    this.callbacks = callbacks;
  }

  public get isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public get isBusy(): boolean {
    if (this.inFlight && Date.now() - this.inFlightStartedAt > this.requestTimeoutMs) {
      this.inFlight = false;
    }
    return this.inFlight;
  }

  public get droppedCount(): number {
    return this.droppedFrames;
  }

  public connect(wsUrl: string): void {
    const cleanUrl = wsUrl.trim();
    if (!cleanUrl) return;
    if (this.ws && this.url === cleanUrl && this.ws.readyState <= WebSocket.OPEN) {
      return;
    }

    this.disconnect();
    this.url = cleanUrl;
    this.droppedFrames = 0;

    try {
      const socket = new WebSocket(cleanUrl);
      this.ws = socket;

      socket.onopen = () => {
        this.inFlight = false;
        this.callbacks.onStatusChange?.(true);
      };

      socket.onmessage = (event) => {
        this.inFlight = false;
        const roundTripMs = Math.max(0, Date.now() - this.lastSendAt);
        try {
          const parsed = JSON.parse(String(event.data)) as WsServerResponse;
          this.callbacks.onPrediction(parsed, roundTripMs);
        } catch {
          // Ignore malformed frame payload
        }
      };

      socket.onerror = () => {
        this.inFlight = false;
        this.callbacks.onStatusChange?.(false, 'Koneksi WebSocket gagal / server belum aktif');
      };

      socket.onclose = () => {
        this.inFlight = false;
        this.callbacks.onStatusChange?.(false);
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebSocket error';
      this.callbacks.onStatusChange?.(false, msg);
    }
  }

  public disconnect(): void {
    this.inFlight = false;
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.callbacks.onStatusChange?.(false);
  }

  /**
   * Sends a base64-encoded 640x480 JPEG frame only if the socket is idle.
   * Returns false when dropped due to busy state or disconnected socket.
   */
  public sendBase64Frame(base64Jpeg: string, mirror = false): boolean {
    if (!this.isConnected || !this.ws) {
      return false;
    }
    if (this.isBusy) {
      this.droppedFrames += 1;
      return false;
    }

    this.inFlight = true;
    this.inFlightStartedAt = Date.now();
    this.lastSendAt = this.inFlightStartedAt;

    try {
      this.ws.send(JSON.stringify({ image: base64Jpeg, mirror }));
      return true;
    } catch {
      this.inFlight = false;
      return false;
    }
  }
}
