export function normalizeLogProbs(logprobs: number[]): number[] {
  let maxLogProb = -Infinity;

  for (const lp of logprobs) {
    if (isFinite(lp) && lp > maxLogProb) {
      maxLogProb = lp;
    }
  }

  if (!isFinite(maxLogProb)) {
    return logprobs.map(() => -Infinity);
  }

  let sum = 0;
  for (const lp of logprobs) {
    if (isFinite(lp)) {
      sum += Math.exp(lp - maxLogProb);
    }
  }

  if (sum === 0) {
    return logprobs.map(() => -Infinity);
  }

  const logZ = maxLogProb + Math.log(sum);
  return logprobs.map(lp => (isFinite(lp) ? lp - logZ : -Infinity));
}

export function toNormalizedProbs(logprobs: number[]): number[] {
  const normalized = normalizeLogProbs(logprobs);
  return normalized.map(lp => (isFinite(lp) ? Math.exp(lp) : 0));
}

