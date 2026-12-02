/**
 * Anti-flicker sliding-window majority voter + confidence threshold + cooldown debouncer.
 * Prevents single-frame noise and duplicate repeats ("AAAAA") when holding a sign.
 */

export interface PredictionSmootherOptions {
  windowSize?: number;
  minVotes?: number;
  confidenceThreshold?: number;
  cooldownMs?: number;
}

export interface SmoothedPrediction {
  stableLabel: string | null;
  committedToken: string | null;
  voteCount: number;
  windowSize: number;
}

export class PredictionSmoother {
  private readonly windowSize: number;
  private readonly minVotes: number;
  private readonly confidenceThreshold: number;
  private readonly cooldownMs: number;
  private readonly buffer: Array<string | null> = [];
  private lastCommittedLabel: string | null = null;
  private lastCommitTsMs = 0;

  constructor(options: PredictionSmootherOptions = {}) {
    this.windowSize = options.windowSize ?? 6;
    this.minVotes = options.minVotes ?? 4;
    this.confidenceThreshold = options.confidenceThreshold ?? 0.75;
    this.cooldownMs = options.cooldownMs ?? 1200;
  }

  public reset(): void {
    this.buffer.length = 0;
    this.lastCommittedLabel = null;
    this.lastCommitTsMs = 0;
  }

  public push(
    rawLabel: string | null,
    confidence: number,
    nowMs: number = Date.now()
  ): SmoothedPrediction {
    const candidate =
      rawLabel !== null && confidence >= this.confidenceThreshold ? rawLabel : null;

    this.buffer.push(candidate);
    if (this.buffer.length > this.windowSize) {
      this.buffer.shift();
    }

    const counts = new Map<string, number>();
    for (const item of this.buffer) {
      if (item !== null) {
        counts.set(item, (counts.get(item) ?? 0) + 1);
      }
    }

    let topLabel: string | null = null;
    let topVotes = 0;
    for (const [label, count] of counts.entries()) {
      if (count > topVotes) {
        topVotes = count;
        topLabel = label;
      }
    }

    if (topLabel === null || topVotes < this.minVotes) {
      return {
        stableLabel: null,
        committedToken: null,
        voteCount: topVotes,
        windowSize: this.windowSize,
      };
    }

    const isDifferent = topLabel !== this.lastCommittedLabel;
    const cooldownElapsed = nowMs - this.lastCommitTsMs >= this.cooldownMs;

    if (isDifferent || cooldownElapsed) {
      this.lastCommittedLabel = topLabel;
      this.lastCommitTsMs = nowMs;
      return {
        stableLabel: topLabel,
        committedToken: topLabel,
        voteCount: topVotes,
        windowSize: this.windowSize,
      };
    }

    return {
      stableLabel: topLabel,
      committedToken: null,
      voteCount: topVotes,
      windowSize: this.windowSize,
    };
  }
}
