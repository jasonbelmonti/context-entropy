import { normalizeLogProbs } from "./utils";

/**
 * Calculate KL divergence from uniform distribution.
 * KL(P||U) = Σ p(x) * log(p(x) / u(x))
 * where u(x) = 1/n for all x (based on all logprobs including -Infinity)
 */
export function calculateKLDivergenceFromUniform(logprobs: number[]): number {
  const n = logprobs.length;

  if (n === 0) return 0;

  const normalized = normalizeLogProbs(logprobs);
  const uniformLogProb = Math.log(1 / n);
  let kl = 0;

  for (const logprob of normalized) {
    if (isFinite(logprob)) {
      const p = Math.exp(logprob);
      if (p > 0) {
        kl += p * (logprob - uniformLogProb);
      }
    }
  }

  return kl;
}
