import type { TokenLogProb, MetricsResult, MetricsOptions, TokenMetrics, WindowMetrics, ResponseMetrics } from "../types";
import { calculateEntropy } from "./entropy";
import { calculatePerplexity } from "./perplexity";
import { calculateNormalizedEntropy } from "./normalized";
import { calculateVariance } from "./variance";
import { calculateTopKMass } from "./topk";
import { calculateKLDivergenceFromUniform } from "./kl";
import { calculateGiniCoefficient } from "./gini";

export function computeMetrics(tokens: TokenLogProb[], options: MetricsOptions): MetricsResult {
  const { granularity, windowSize = 5 } = options;

  const result: MetricsResult = {
    tokenLevel: [],
    windowLevel: [],
    responseLevel: {} as ResponseMetrics,
  };

  // Token-level metrics
  if (granularity.includes('token')) {
    result.tokenLevel = tokens.map((token, position) => {
      const logprobs = [token.logprob, ...(token.topAlternatives?.map(t => t.logprob) || [])];
      return computeTokenMetrics(token.token, position, logprobs);
    });
  }

  // Window-level metrics
  if (granularity.includes('window')) {
    for (let i = 0; i <= tokens.length - windowSize; i++) {
      const window = tokens.slice(i, i + windowSize);
      const allLogprobs = window.flatMap(t => [t.logprob, ...(t.topAlternatives?.map(a => a.logprob) || [])]);
      result.windowLevel.push(computeWindowMetrics(i, i + windowSize - 1, windowSize, allLogprobs));
    }
  }

  // Response-level metrics
  if (granularity.includes('response')) {
    const allLogprobs = tokens.flatMap(t => [t.logprob, ...(t.topAlternatives?.map(a => a.logprob) || [])]);
    result.responseLevel = computeResponseMetrics(tokens.length, allLogprobs, result.tokenLevel);
  }

  return result;
}

function computeTokenMetrics(token: string, position: number, logprobs: number[]): TokenMetrics {
  const entropy = calculateEntropy(logprobs);
  const perplexity = calculatePerplexity(entropy);
  const normalizedEntropy = calculateNormalizedEntropy(entropy, logprobs.length);
  const variance = calculateVariance(logprobs);
  const topKMass = calculateTopKMass(logprobs, Math.min(5, logprobs.length));
  const klDivergence = calculateKLDivergenceFromUniform(logprobs);
  const giniCoefficient = calculateGiniCoefficient(logprobs);

  return {
    position,
    token,
    entropy,
    perplexity,
    normalizedEntropy,
    variance,
    topKMass,
    klDivergence,
    giniCoefficient,
  };
}

function computeWindowMetrics(startPosition: number, endPosition: number, windowSize: number, logprobs: number[]): WindowMetrics {
  const entropy = calculateEntropy(logprobs);
  const perplexity = calculatePerplexity(entropy);
  const normalizedEntropy = calculateNormalizedEntropy(entropy, logprobs.length);
  const variance = calculateVariance(logprobs);
  const topKMass = calculateTopKMass(logprobs, Math.min(5, logprobs.length));
  const klDivergence = calculateKLDivergenceFromUniform(logprobs);
  const giniCoefficient = calculateGiniCoefficient(logprobs);

  return {
    startPosition,
    endPosition,
    windowSize,
    entropy,
    perplexity,
    normalizedEntropy,
    variance,
    topKMass,
    klDivergence,
    giniCoefficient,
  };
}

function computeResponseMetrics(tokenCount: number, allLogprobs: number[], tokenMetrics: TokenMetrics[]): ResponseMetrics {
  const entropy = calculateEntropy(allLogprobs);
  const perplexity = calculatePerplexity(entropy);
  const normalizedEntropy = calculateNormalizedEntropy(entropy, allLogprobs.length);
  const variance = calculateVariance(allLogprobs);
  const topKMass = calculateTopKMass(allLogprobs, Math.min(5, allLogprobs.length));
  const klDivergence = calculateKLDivergenceFromUniform(allLogprobs);
  const giniCoefficient = calculateGiniCoefficient(allLogprobs);

  const entropies = tokenMetrics.map(t => t.entropy);
  const avgEntropy = entropies.reduce((a, b) => a + b, 0) / entropies.length || 0;
  const maxEntropy = Math.max(...entropies, 0);
  const minEntropy = Math.min(...entropies, 0);
  const mean = avgEntropy;
  const stdDevEntropy = Math.sqrt(entropies.reduce((sum, e) => sum + Math.pow(e - mean, 2), 0) / entropies.length) || 0;

  return {
    tokenCount,
    entropy,
    perplexity,
    normalizedEntropy,
    variance,
    topKMass,
    klDivergence,
    giniCoefficient,
    avgEntropy,
    maxEntropy,
    minEntropy,
    stdDevEntropy,
  };
}

export * from "./entropy";
export * from "./perplexity";
export * from "./normalized";
export * from "./variance";
export * from "./topk";
export * from "./kl";
export * from "./gini";
