import { toNormalizedProbs } from "./utils";

/**
 * Calculate Gini coefficient of probability distribution.
 * 0 = perfect equality (uniform), 1 = perfect inequality (single token)
 */
export function calculateGiniCoefficient(logprobs: number[]): number {
  // Include all probabilities (treating -Infinity as 0)
  const probs = toNormalizedProbs(logprobs).sort((a, b) => a - b);

  if (probs.length === 0) return 0;

  const n = probs.length;
  let numerator = 0;
  let denominator = 0;

  for (let i = 0; i < n; i++) {
    numerator += (i + 1) * probs[i];
    denominator += probs[i];
  }

  if (denominator === 0) return 0;

  return (2 * numerator) / (n * denominator) - (n + 1) / n;
}
