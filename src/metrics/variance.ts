/**
 * Calculate variance of logprob distribution
 */
export function calculateVariance(logprobs: number[]): number {
  const probs = logprobs
    .filter(lp => isFinite(lp))
    .map(lp => Math.exp(lp));

  if (probs.length === 0) return 0;

  const mean = probs.reduce((sum, p) => sum + p, 0) / probs.length;
  const variance = probs.reduce((sum, p) => sum + Math.pow(p - mean, 2), 0) / probs.length;

  return variance;
}
