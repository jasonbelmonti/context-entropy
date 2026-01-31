/**
 * Calculate normalized entropy (scaled 0-1)
 * Normalized = entropy / log(vocabulary_size)
 */
export function calculateNormalizedEntropy(entropy: number, vocabularySize: number): number {
  if (vocabularySize <= 1) return 0;
  const maxEntropy = Math.log(vocabularySize);
  return entropy / maxEntropy;
}
