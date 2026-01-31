/**
 * Calculate Shannon entropy from log probabilities
 * H = -Σ(p * log(p))
 */
export function calculateEntropy(logprobs: number[]): number {
  let entropy = 0;

  for (const logprob of logprobs) {
    if (!isFinite(logprob)) continue; // Skip -Infinity (p=0)
    const p = Math.exp(logprob);
    if (p > 0) {
      entropy -= p * logprob;
    }
  }

  return entropy;
}
