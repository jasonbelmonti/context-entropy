import type { Database } from "bun:sqlite";
import type { BenchmarkDefinition, ResponseResult, TokenMetrics } from "../types";

export function saveBenchmarkRun(db: Database, definition: BenchmarkDefinition): string {
  const id = `run-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const timestamp = Date.now();
  const config = JSON.stringify(definition);

  const stmt = db.prepare(
    `INSERT INTO benchmark_runs (id, name, timestamp, config) VALUES (?, ?, ?, ?)`
  );
  stmt.run(id, definition.name, timestamp, config);

  return id;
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
      0, // logprob (placeholder)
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
