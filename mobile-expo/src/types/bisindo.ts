/**
 * Shared TypeScript types for BISINDO Edge Translator mobile client.
 */

export interface HandLandmark {
  x: number;
  y: number;
  z?: number;
}

export interface HandednessCategory {
  categoryName: string;
  score: number;
  displayName?: string;
}

export type HandednessInput = string | HandednessCategory | HandednessCategory[];

export type EdgeMode = 'edge' | 'bridge';

export interface PredictionResult {
  label: string | null;
  confidence: number;
  probabilities?: number[];
  latencyMs: number;
  handsDetected: number;
  landmarks: HandLandmark[][];
  handedness: string[];
  source: EdgeMode;
  delegates?: Record<string, string>;
  error?: string;
}

export interface TelemetryMetrics {
  fps: number;
  latencyMs: number;
  confidence: number;
  handsDetected: number;
  activeMode: EdgeMode;
  isNativeEdgeAvailable: boolean;
  delegateLabel?: string;
  isConnected?: boolean;
  droppedFrames?: number;
}

export interface MlpLayerWeights {
  weights: number[][];
  bias: number[];
}

export interface MlpWeightsModel {
  model_type: string;
  feature_dim: number;
  activation: string;
  out_activation?: string;
  classes: string[];
  scaler: {
    mean: number[];
    scale: number[];
  };
  layers: MlpLayerWeights[];
  metadata?: Record<string, unknown>;
}

export type LightingCondition = 'Terang' | 'Standar' | 'Redup';
export type BackgroundCondition = 'Polos' | 'Ramai';

export interface BenchmarkSessionSummary {
  id: string;
  respondentName: string;
  lighting: LightingCondition;
  background: BackgroundCondition;
  mode: EdgeMode;
  startedAtIso: string;
  endedAtIso: string;
  durationSec: number;
  totalFrames: number;
  avgFps: number;
  avgLatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  p95LatencyMs: number;
  committedCount: number;
  stabilityRatePct: number;
  committedLabels: string[];
  notes?: string;
}
