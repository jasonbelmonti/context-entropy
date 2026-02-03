import type { Database } from "bun:sqlite";
import type { BenchmarkDefinition, MetricsResult, ResponseResult, TokenMetrics, WindowMetrics } from "../types";

export function saveBenchmarkRun(db: Database, definition: BenchmarkDefinition): string {
  const id = `run-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const timestamp = Date.now();
  const config = serializeBenchmarkDefinition(definition);

  const stmt = db.prepare(
    `INSERT INTO benchmark_runs (id, name, timestamp, config) VALUES (?, ?, ?, ?)`
  );
  stmt.run(id, definition.name, timestamp, config);

  return id;
}

function serializeBenchmarkDefinition(definition: BenchmarkDefinition): string {
  try {
    return JSON.stringify(definition, (_key, value) => {
      if (value instanceof Map) {
        return { __type: "Map", entries: Array.from(value.entries()) };
      }
      if (typeof value === "function") {
        throw new Error("Functions are not serializable in benchmark definitions.");
      }
      return value;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`BenchmarkDefinition is not JSON-serializable: ${message}`);
  }
}

export function saveResponse(db: Database, runId: string, response: ResponseResult): void {
  const isHallucination = response.isHallucination ? 1 : 0;

  const stmt = db.prepare(
    `INSERT INTO responses (id, run_id, prompt_id, provider, model, content, is_hallucination, hallucination_score, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  stmt.run(
    response.id,
    runId,
    response.promptId,
    response.provider,
    response.model,
    response.content,
    isHallucination,
    response.hallucinationScore,
    Date.now()
  );
}

export function saveTokenMetrics(db: Database, responseId: string, metrics: TokenMetrics[]): void {
  const stmt = db.prepare(
    `INSERT INTO token_metrics (id, response_id, position, token, logprob, entropy, perplexity, normalized_entropy, variance, top_k_mass, kl_divergence, gini_coefficient)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const metric of metrics) {
    const id = `token-${responseId}-${metric.position}`;
    stmt.run(
      id,
      responseId,
      metric.position,
      metric.token,
      metric.logprob,
      metric.entropy,
      metric.perplexity,
      metric.normalizedEntropy,
      metric.variance,
      metric.topKMass,
      metric.klDivergence,
      metric.giniCoefficient
    );
  }
}

export function saveAggregateMetrics(db: Database, responseId: string, metrics: MetricsResult): void {
  const stmt = db.prepare(
    `INSERT INTO aggregate_metrics (id, response_id, granularity, window_size, avg_entropy, max_entropy, min_entropy, avg_perplexity, max_perplexity, min_perplexity)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const insertAggregate = (
    granularity: "response" | "window",
    windowSize: number | null,
    entropies: number[],
    perplexities: number[]
  ) => {
    const entropyStats = aggregateStats(entropies);
    const perplexityStats = aggregateStats(perplexities);

    if (!entropyStats || !perplexityStats) return;

    const id = `agg-${responseId}-${granularity}-${windowSize ?? "response"}`;
    stmt.run(
      id,
      responseId,
      granularity,
      windowSize,
      entropyStats.avg,
      entropyStats.max,
      entropyStats.min,
      perplexityStats.avg,
      perplexityStats.max,
      perplexityStats.min
    );
  };

  if (metrics.tokenLevel.length > 0) {
    insertAggregate(
      "response",
      null,
      metrics.tokenLevel.map(t => t.entropy),
      metrics.tokenLevel.map(t => t.perplexity)
    );
  }

  if (metrics.windowLevel.length > 0) {
    const grouped = groupByWindowSize(metrics.windowLevel);
    for (const [size, windows] of grouped.entries()) {
      insertAggregate(
        "window",
        size,
        windows.map(w => w.entropy),
        windows.map(w => w.perplexity)
      );
    }
  }
}

function aggregateStats(values: number[]): { avg: number; min: number; max: number } | null {
  const finite = values.filter(value => Number.isFinite(value));
  if (finite.length === 0) return null;
  const sum = finite.reduce((acc, value) => acc + value, 0);
  return {
    avg: sum / finite.length,
    min: Math.min(...finite),
    max: Math.max(...finite),
  };
}

function groupByWindowSize(windows: WindowMetrics[]): Map<number, WindowMetrics[]> {
  const grouped = new Map<number, WindowMetrics[]>();
  for (const window of windows) {
    const existing = grouped.get(window.windowSize);
    if (existing) {
      existing.push(window);
    } else {
      grouped.set(window.windowSize, [window]);
    }
  }
  return grouped;
}
