/**
 * Calculate perplexity from entropy
 * Perplexity = exp(entropy)
 */
export function calculatePerplexity(entropy: number): number {
  return Math.exp(entropy);
}
