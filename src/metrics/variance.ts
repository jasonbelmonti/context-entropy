import { toNormalizedProbs } from "./utils";

/**
 * Calculate variance of probability distribution.
 * Probabilities are normalized to sum to 1.
 */
export function calculateVariance(logprobs: number[]): number {
  const probs = toNormalizedProbs(logprobs);

  if (probs.length === 0) return 0;

  const mean = probs.reduce((sum, p) => sum + p, 0) / probs.length;
  const variance = probs.reduce((sum, p) => sum + Math.pow(p - mean, 2), 0) / probs.length;

  return variance;
}
