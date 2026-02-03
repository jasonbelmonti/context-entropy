import { normalizeLogProbs } from "./utils";

/**
 * Calculate Shannon entropy from log probabilities.
 * H = -Σ(p * log(p))
 *
 * Logprobs are normalized to ensure a valid distribution.
 */
export function calculateEntropy(logprobs: number[]): number {
  const normalized = normalizeLogProbs(logprobs);
  let entropy = 0;

  for (const logprob of normalized) {
    if (!isFinite(logprob)) continue; // Skip -Infinity (p=0)
    const p = Math.exp(logprob);
    if (p > 0) {
      entropy -= p * logprob;
    }
  }

  return entropy;
}
