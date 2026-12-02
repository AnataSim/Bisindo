import fs from 'node:fs';
import { normalizeHands } from '../../mobile-expo/src/ml/normalizer.ts';
import { MlpInferenceEngine } from '../../mobile-expo/src/ml/mlpInference.ts';

const [, , casesPath, weightsPath] = process.argv;
if (!casesPath || !weightsPath) {
  console.error('Usage: node verify_parity_ts.mjs <cases.json> <weights.json>');
  process.exit(2);
}

const cases = JSON.parse(fs.readFileSync(casesPath, 'utf-8'));
const model = JSON.parse(fs.readFileSync(weightsPath, 'utf-8'));
const engine = new MlpInferenceEngine(model);

const outputs = cases.map((tc) => {
  const normalized = normalizeHands(
    tc.hands,
    tc.handedness,
    Boolean(tc.mirrorX),
    tc.aspectRatio ?? 1.0
  );
  const prediction = engine.predict(normalized);
  return {
    name: tc.name,
    normalized,
    probabilities: prediction.probabilities,
    label: prediction.label,
    confidence: prediction.confidence,
  };
});

process.stdout.write(JSON.stringify(outputs));
