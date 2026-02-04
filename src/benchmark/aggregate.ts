import type { AggregateStat, BenchmarkAggregate, BenchmarkResult, ResponseResult } from "../types";

const METRIC_KEYS = [
  "entropy",
  "perplexity",
  "normalizedEntropy",
  "variance",
  "topKMass",
  "klDivergence",
  "giniCoefficient",
  "avgEntropy",
  "maxEntropy",
  "minEntropy",
  "stdDevEntropy",
] as const;

export function aggregateBenchmark(result: BenchmarkResult): BenchmarkAggregate {
  const byPrompt = new Map<string, GroupAggregate>();

  for (const response of result.responses) {
    const key = `${response.promptId}::${response.variant ?? ""}::${response.provider}::${response.model}`;
    let group = byPrompt.get(key);
    if (!group) {
      group = {
        promptId: response.promptId,
        prompt: response.prompt,
        variant: response.variant,
        provider: response.provider,
        model: response.model,
        runs: 0,
        evalScores: [],
        metrics: new Map<string, number[]>(),
      };
      byPrompt.set(key, group);
    }

    group.runs += 1;
    if (typeof response.evalScore === "number") {
      group.evalScores.push(response.evalScore);
    }

    const responseMetrics = response.metrics.responseLevel as Record<string, number>;
    for (const metric of METRIC_KEYS) {
      const value = responseMetrics?.[metric];
      if (typeof value === "number" && Number.isFinite(value)) {
        const list = group.metrics.get(metric) ?? [];
        list.push(value);
        group.metrics.set(metric, list);
      }
    }
  }

  const aggregates = Array.from(byPrompt.values()).map((group) => {
    const metrics: Record<string, AggregateStat> = {};
    for (const [key, values] of group.metrics.entries()) {
      metrics[key] = summarize(values);
    }
    return {
      promptId: group.promptId,
      prompt: group.prompt,
      variant: group.variant,
      provider: group.provider,
      model: group.model,
      runs: group.runs,
      eval: group.evalScores.length ? summarize(group.evalScores) : undefined,
      metrics,
    };
  });

  const correlations = computeCorrelations(result.responses);

  return {
    byPrompt: aggregates,
    correlations,
  };
}

function summarize(values: number[]): AggregateStat {
  const avg = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + Math.pow(value - avg, 2), 0) / values.length;
  return {
    avg,
    stdDev: Math.sqrt(variance),
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

function computeCorrelations(responses: ResponseResult[]): Record<string, number> {
  const correlations: Record<string, number> = {};
  const evalPairs = responses
    .filter((r) => typeof r.evalScore === "number" && Number.isFinite(r.evalScore))
    .map((r) => ({
      eval: r.evalScore as number,
      metrics: r.metrics.responseLevel as Record<string, number>,
    }));

  for (const key of METRIC_KEYS) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const entry of evalPairs) {
      const value = entry.metrics?.[key];
      if (typeof value === "number" && Number.isFinite(value)) {
        xs.push(value);
        ys.push(entry.eval);
      }
    }
    correlations[key] = pearson(xs, ys);
  }

  return correlations;
}

function pearson(xs: number[], ys: number[]): number {
  if (xs.length < 2 || ys.length < 2 || xs.length !== ys.length) return Number.NaN;
  const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
  const meanY = ys.reduce((sum, y) => sum + y, 0) / ys.length;
  let numerator = 0;
  let denomX = 0;
  let denomY = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    numerator += dx * dy;
    denomX += dx * dx;
    denomY += dy * dy;
  }
  const denom = Math.sqrt(denomX * denomY);
  if (!denom) return Number.NaN;
  return numerator / denom;
}

interface GroupAggregate {
  promptId: string;
  prompt?: string;
  variant?: string;
  provider: string;
  model: string;
  runs: number;
  evalScores: number[];
  metrics: Map<string, number[]>;
}
