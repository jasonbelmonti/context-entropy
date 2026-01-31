/**
 * Calculate probability mass concentrated in top-k tokens
 */
export function calculateTopKMass(logprobs: number[], k: number): number {
  const probs = logprobs
    .filter(lp => isFinite(lp))
    .map(lp => Math.exp(lp))
    .sort((a, b) => b - a); // Sort descending

  const topK = probs.slice(0, k);
  return topK.reduce((sum, p) => sum + p, 0);
}
