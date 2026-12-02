/**
 * Pure TypeScript MLP forward-pass engine (StandardScaler + Dense + ReLU + Softmax).
 * Executes single-frame 84 -> 128 -> 64 -> 36 inference in < 2 ms offline on-device.
 */

import type { MlpWeightsModel } from '../types/bisindo';

export interface MlpPredictionOutput {
  label: string;
  confidence: number;
  probabilities: number[];
}

export class MlpInferenceEngine {
  private readonly model: MlpWeightsModel;
  private readonly mean: number[];
  private readonly invScale: number[];

  constructor(model: MlpWeightsModel) {
    if (!model || !model.scaler || !model.layers || model.layers.length === 0) {
      throw new Error('Invalid BISINDO MLP weights model JSON.');
    }
    this.model = model;
    this.mean = model.scaler.mean;
    this.invScale = model.scaler.scale.map((s) => (Math.abs(s) > 1e-12 ? 1.0 / s : 1.0));
  }

  public get classes(): string[] {
    return this.model.classes;
  }

  public get featureDim(): number {
    return this.model.feature_dim;
  }

  public predictProba(features: number[]): number[] {
    if (features.length !== this.model.feature_dim) {
      throw new Error(
        `Expected ${this.model.feature_dim} features, received ${features.length}`
      );
    }

    // 1. StandardScaler transform
    let current = new Array<number>(features.length);
    for (let i = 0; i < features.length; i += 1) {
      current[i] = (features[i] - this.mean[i]) * this.invScale[i];
    }

    // 2. Dense layers (ReLU for hidden, linear logits for output)
    const layers = this.model.layers;
    for (let l = 0; l < layers.length; l += 1) {
      const { weights, bias } = layers[l];
      const outDim = bias.length;
      const next = new Array<number>(outDim);
      const isOutput = l === layers.length - 1;

      for (let j = 0; j < outDim; j += 1) {
        let sum = bias[j];
        for (let i = 0; i < current.length; i += 1) {
          sum += current[i] * weights[i][j];
        }
        next[j] = isOutput ? sum : sum > 0 ? sum : 0;
      }
      current = next;
    }

    // 3. Numerically stable Softmax
    let maxLogit = -Infinity;
    for (let j = 0; j < current.length; j += 1) {
      if (current[j] > maxLogit) {
        maxLogit = current[j];
      }
    }

    const probs = new Array<number>(current.length);
    let expSum = 0;
    for (let j = 0; j < current.length; j += 1) {
      const e = Math.exp(current[j] - maxLogit);
      probs[j] = e;
      expSum += e;
    }

    const invSum = expSum > 0 ? 1.0 / expSum : 1.0 / current.length;
    for (let j = 0; j < probs.length; j += 1) {
      probs[j] *= invSum;
    }

    return probs;
  }

  public predict(features: number[]): MlpPredictionOutput {
    const probabilities = this.predictProba(features);
    let bestIdx = 0;
    let bestConf = probabilities[0] ?? 0;

    for (let i = 1; i < probabilities.length; i += 1) {
      if (probabilities[i] > bestConf) {
        bestConf = probabilities[i];
        bestIdx = i;
      }
    }

    return {
      label: this.model.classes[bestIdx] ?? 'Unknown',
      confidence: bestConf,
      probabilities,
    };
  }
}
