/**
 * Indonesian Text-to-Speech (TTS) service powered by expo-speech (locale: id-ID).
 */

import * as Speech from 'expo-speech';

export interface SpeakOptions {
  rate?: number;
  pitch?: number;
  interrupt?: boolean;
}

class TtsService {
  private isSpeaking = false;

  public async speak(text: string, options: SpeakOptions = {}): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    try {
      if (options.interrupt !== false) {
        await Speech.stop();
      }
      this.isSpeaking = true;
      Speech.speak(trimmed, {
        language: 'id-ID',
        rate: options.rate ?? 0.95,
        pitch: options.pitch ?? 1.0,
        onDone: () => {
          this.isSpeaking = false;
        },
        onStopped: () => {
          this.isSpeaking = false;
        },
        onError: () => {
          this.isSpeaking = false;
        },
      });
    } catch {
      this.isSpeaking = false;
    }
  }

  public async stop(): Promise<void> {
    try {
      this.isSpeaking = false;
      await Speech.stop();
    } catch {
      // No-op when speech engine is unavailable
    }
  }

  public get speaking(): boolean {
    return this.isSpeaking;
  }
}

export const ttsService = new TtsService();
