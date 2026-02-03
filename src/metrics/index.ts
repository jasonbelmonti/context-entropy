import type { TokenLogProb, MetricsResult, MetricsOptions, TokenMetrics, WindowMetrics, ResponseMetrics } from "../types";
import { calculateEntropy } from "./entropy";
import { calculatePerplexity } from "./perplexity";
import { calculateNormalizedEntropy } from "./normalized";
import { calculateVariance } from "./variance";
import { calculateTopKMass } from "./topk";
import { calculateKLDivergenceFromUniform } from "./kl";
import { calculateGiniCoefficient } from "./gini";

type MetricKey = NonNullable<MetricsOptions["metrics"]>[number];

export function computeMetrics(tokens: TokenLogProb[], options: MetricsOptions): MetricsResult {
  const { granularity, windowSize = 5 } = options;
  const requestedMetrics = options.metrics?.length ? new Set(options.metrics) : null;
  const wantsMetric = (metric: MetricKey) => !requestedMetrics || requestedMetrics.has(metric);

  const result: MetricsResult = {
    tokenLevel: [],
    windowLevel: [],
    responseLevel: {} as ResponseMetrics,
  };

  const needsTokenMetrics = granularity.includes("token") || granularity.includes("window") || granularity.includes("response");
  const tokenMetrics = needsTokenMetrics
    ? tokens.map((token, position) => computeTokenMetrics(token, position, wantsMetric))
    : [];

  if (granularity.includes("token")) {
    result.tokenLevel = tokenMetrics;
  }

  // Window-level metrics
  if (granularity.includes("window") && windowSize > 0) {
    for (let i = 0; i + windowSize <= tokenMetrics.length; i++) {
      const windowMetrics = tokenMetrics.slice(i, i + windowSize);
      result.windowLevel.push(computeWindowMetrics(i, i + windowSize - 1, windowSize, windowMetrics, wantsMetric));
    }
  }

  // Response-level metrics
  if (granularity.includes("response")) {
    result.responseLevel = computeResponseMetrics(tokenMetrics.length, tokenMetrics, wantsMetric);
  }

  return result;
}

function computeTokenMetrics(token: TokenLogProb, position: number, wantsMetric: (metric: MetricKey) => boolean): TokenMetrics {
  const logprobs = collectLogProbs(token);
  const needsEntropy = wantsMetric("entropy") || wantsMetric("perplexity") || wantsMetric("normalized");

  const entropy = needsEntropy ? calculateEntropy(logprobs) : Number.NaN;
  const perplexity = wantsMetric("perplexity") ? calculatePerplexity(entropy) : Number.NaN;
  const normalizedEntropy = wantsMetric("normalized") ? calculateNormalizedEntropy(entropy, logprobs.length) : Number.NaN;
  const variance = wantsMetric("variance") ? calculateVariance(logprobs) : Number.NaN;
  const topKMass = wantsMetric("topk") ? calculateTopKMass(logprobs, Math.min(5, logprobs.length)) : Number.NaN;
  const klDivergence = wantsMetric("kl") ? calculateKLDivergenceFromUniform(logprobs) : Number.NaN;
  const giniCoefficient = wantsMetric("gini") ? calculateGiniCoefficient(logprobs) : Number.NaN;

  return {
    position,
    token: token.token,
    logprob: token.logprob,
    entropy,
    perplexity,
    normalizedEntropy,
    variance,
    topKMass,
    klDivergence,
    giniCoefficient,
  };
}

function computeWindowMetrics(
  startPosition: number,
  endPosition: number,
  windowSize: number,
  windowMetrics: TokenMetrics[],
  wantsMetric: (metric: MetricKey) => boolean
): WindowMetrics {
  const entropy = averageMetric(windowMetrics.map(t => t.entropy), windowMetrics.length);
  const perplexity = averageMetric(windowMetrics.map(t => t.perplexity), windowMetrics.length);
  const normalizedEntropy = averageMetric(windowMetrics.map(t => t.normalizedEntropy), windowMetrics.length);
  const variance = averageMetric(windowMetrics.map(t => t.variance), windowMetrics.length);
  const topKMass = averageMetric(windowMetrics.map(t => t.topKMass), windowMetrics.length);
  const klDivergence = averageMetric(windowMetrics.map(t => t.klDivergence), windowMetrics.length);
  const giniCoefficient = averageMetric(windowMetrics.map(t => t.giniCoefficient), windowMetrics.length);

  return {
    startPosition,
    endPosition,
    windowSize,
    entropy: wantsMetric("entropy") ? entropy : Number.NaN,
    perplexity: wantsMetric("perplexity") ? perplexity : Number.NaN,
    normalizedEntropy: wantsMetric("normalized") ? normalizedEntropy : Number.NaN,
    variance: wantsMetric("variance") ? variance : Number.NaN,
    topKMass: wantsMetric("topk") ? topKMass : Number.NaN,
    klDivergence: wantsMetric("kl") ? klDivergence : Number.NaN,
    giniCoefficient: wantsMetric("gini") ? giniCoefficient : Number.NaN,
  };
}

function computeResponseMetrics(
  tokenCount: number,
  tokenMetrics: TokenMetrics[],
  wantsMetric: (metric: MetricKey) => boolean
): ResponseMetrics {
  const entropies = tokenMetrics.map(t => t.entropy);
  const avgEntropy = averageMetric(entropies, tokenMetrics.length);
  const maxEntropy = maxMetric(entropies, tokenMetrics.length);
  const minEntropy = minMetric(entropies, tokenMetrics.length);
  const stdDevEntropy = stdDevMetric(entropies, tokenMetrics.length);

  const avgPerplexity = averageMetric(tokenMetrics.map(t => t.perplexity), tokenMetrics.length);
  const avgNormalized = averageMetric(tokenMetrics.map(t => t.normalizedEntropy), tokenMetrics.length);
  const avgVariance = averageMetric(tokenMetrics.map(t => t.variance), tokenMetrics.length);
  const avgTopK = averageMetric(tokenMetrics.map(t => t.topKMass), tokenMetrics.length);
  const avgKl = averageMetric(tokenMetrics.map(t => t.klDivergence), tokenMetrics.length);
  const avgGini = averageMetric(tokenMetrics.map(t => t.giniCoefficient), tokenMetrics.length);

  return {
    tokenCount,
    entropy: wantsMetric("entropy") ? avgEntropy : Number.NaN,
    perplexity: wantsMetric("perplexity") ? avgPerplexity : Number.NaN,
    normalizedEntropy: wantsMetric("normalized") ? avgNormalized : Number.NaN,
    variance: wantsMetric("variance") ? avgVariance : Number.NaN,
    topKMass: wantsMetric("topk") ? avgTopK : Number.NaN,
    klDivergence: wantsMetric("kl") ? avgKl : Number.NaN,
    giniCoefficient: wantsMetric("gini") ? avgGini : Number.NaN,
    avgEntropy: wantsMetric("entropy") ? avgEntropy : Number.NaN,
    maxEntropy: wantsMetric("entropy") ? maxEntropy : Number.NaN,
    minEntropy: wantsMetric("entropy") ? minEntropy : Number.NaN,
    stdDevEntropy: wantsMetric("entropy") ? stdDevEntropy : Number.NaN,
  };
}

function collectLogProbs(token: TokenLogProb): number[] {
  const logprobs: number[] = [];
  const seen = new Set<string>();

  logprobs.push(token.logprob);
  seen.add(token.token);

  for (const alt of token.topAlternatives || []) {
    if (seen.has(alt.token)) continue;
    logprobs.push(alt.logprob);
    seen.add(alt.token);
  }

  return logprobs;
}

function averageMetric(values: number[], totalCount: number): number {
  if (totalCount === 0) return 0;
  const finite = values.filter(value => Number.isFinite(value));
  if (finite.length === 0) return Number.NaN;
  const sum = finite.reduce((acc, value) => acc + value, 0);
  return sum / finite.length;
}

function maxMetric(values: number[], totalCount: number): number {
  if (totalCount === 0) return 0;
  const finite = values.filter(value => Number.isFinite(value));
  if (finite.length === 0) return Number.NaN;
  return Math.max(...finite);
}

function minMetric(values: number[], totalCount: number): number {
  if (totalCount === 0) return 0;
  const finite = values.filter(value => Number.isFinite(value));
  if (finite.length === 0) return Number.NaN;
  return Math.min(...finite);
}

function stdDevMetric(values: number[], totalCount: number): number {
  if (totalCount === 0) return 0;
  const finite = values.filter(value => Number.isFinite(value));
  if (finite.length === 0) return Number.NaN;
  const mean = finite.reduce((acc, value) => acc + value, 0) / finite.length;
  const variance = finite.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / finite.length;
  return Math.sqrt(variance);
}

export * from "./entropy";
export * from "./perplexity";
export * from "./normalized";
export * from "./variance";
export * from "./topk";
export * from "./kl";
export * from "./gini";
