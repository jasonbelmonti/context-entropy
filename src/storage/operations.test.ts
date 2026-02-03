import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { initDatabase } from "./sqlite";
import { saveBenchmarkRun, saveResponse, saveTokenMetrics, saveAggregateMetrics } from "./operations";
import type { BenchmarkDefinition, MetricsResult, ResponseResult, TokenMetrics } from "../types";

test("saveBenchmarkRun - inserts run", () => {
  const db = new Database(":memory:");
  initDatabase(db);

  const definition: BenchmarkDefinition = {
    name: "Test",
    description: "Test benchmark",
    prompts: [],
    hallucinationDetection: { type: "manual", groundTruth: new Map() },
    providers: ["anthropic"],
    concurrency: 1,
  };

  const runId = saveBenchmarkRun(db, definition);

  const result = db.query("SELECT * FROM benchmark_runs WHERE id = ?").get(runId) as any;
  expect(result).toBeDefined();
  expect(result.name).toBe("Test");
});

test("saveBenchmarkRun - rejects non-serializable definition", () => {
  const db = new Database(":memory:");
  initDatabase(db);

  const definition: BenchmarkDefinition = {
    name: "Test",
    description: "Test benchmark",
    prompts: [],
    hallucinationDetection: {
      type: "fact-checking",
      validator: (response: string, groundTruth: string) => response === groundTruth,
    },
    providers: ["anthropic"],
    concurrency: 1,
  };

  expect(() => saveBenchmarkRun(db, definition)).toThrow("JSON-serializable");
});

test("saveResponse - inserts response", () => {
  const db = new Database(":memory:");
  initDatabase(db);

  const runId = "run-1";
  db.exec(`INSERT INTO benchmark_runs (id, name, timestamp, config) VALUES ('${runId}', 'Test', ${Date.now()}, '{}')`);

  const response: ResponseResult = {
    id: "resp-1",
    promptId: "prompt-1",
    provider: "anthropic",
    model: "claude-3",
    content: "Paris",
    isHallucination: false,
    hallucinationScore: 0.1,
    metrics: { tokenLevel: [], windowLevel: [], responseLevel: {} as any },
  };

  saveResponse(db, runId, response);

  const result = db.query("SELECT * FROM responses WHERE id = ?").get("resp-1") as any;
  expect(result).toBeDefined();
  expect(result.content).toBe("Paris");
});

test("saveTokenMetrics - inserts token metrics", () => {
  const db = new Database(":memory:");
  initDatabase(db);

  const responseId = "resp-1";
  db.exec(`INSERT INTO benchmark_runs (id, name, timestamp, config) VALUES ('run-1', 'Test', ${Date.now()}, '{}')`);
  db.exec(`INSERT INTO responses (id, run_id, prompt_id, provider, model, content, is_hallucination, hallucination_score, timestamp)
           VALUES ('${responseId}', 'run-1', 'prompt-1', 'anthropic', 'claude-3', 'test', 0, 0.1, ${Date.now()})`);

  const metrics: TokenMetrics[] = [
    {
      position: 0,
      token: "Hello",
      logprob: -0.2,
      entropy: 2.5,
      perplexity: 5.0,
      normalizedEntropy: 0.8,
      variance: 0.1,
      topKMass: 0.95,
      klDivergence: 0.05,
      giniCoefficient: 0.3,
    },
  ];

  saveTokenMetrics(db, responseId, metrics);

  const result = db.query("SELECT * FROM token_metrics WHERE response_id = ?").get(responseId) as any;
  expect(result).toBeDefined();
  expect(result.token).toBe("Hello");
  expect(result.entropy).toBe(2.5);
  expect(result.logprob).toBeCloseTo(-0.2, 5);
});

test("saveAggregateMetrics - inserts aggregate metrics", () => {
  const db = new Database(":memory:");
  initDatabase(db);

  const responseId = "resp-agg";
  db.exec(`INSERT INTO benchmark_runs (id, name, timestamp, config) VALUES ('run-1', 'Test', ${Date.now()}, '{}')`);
  db.exec(`INSERT INTO responses (id, run_id, prompt_id, provider, model, content, is_hallucination, hallucination_score, timestamp)
           VALUES ('${responseId}', 'run-1', 'prompt-1', 'anthropic', 'claude-3', 'test', 0, 0.1, ${Date.now()})`);

  const metrics: MetricsResult = {
    tokenLevel: [
      {
        position: 0,
        token: "Hello",
        logprob: -0.2,
        entropy: 1.2,
        perplexity: 3.3,
        normalizedEntropy: 0.7,
        variance: 0.1,
        topKMass: 0.9,
        klDivergence: 0.05,
        giniCoefficient: 0.2,
      },
    ],
    windowLevel: [
      {
        startPosition: 0,
        endPosition: 0,
        windowSize: 1,
        entropy: 1.2,
        perplexity: 3.3,
        normalizedEntropy: 0.7,
        variance: 0.1,
        topKMass: 0.9,
        klDivergence: 0.05,
        giniCoefficient: 0.2,
      },
    ],
    responseLevel: {} as any,
  };

  saveAggregateMetrics(db, responseId, metrics);

  const responseAggregate = db.query("SELECT * FROM aggregate_metrics WHERE response_id = ? AND granularity = 'response'").get(responseId) as any;
  expect(responseAggregate).toBeDefined();
  expect(responseAggregate.avg_entropy).toBeCloseTo(1.2, 5);

  const windowAggregate = db.query("SELECT * FROM aggregate_metrics WHERE response_id = ? AND granularity = 'window'").get(responseId) as any;
  expect(windowAggregate).toBeDefined();
  expect(windowAggregate.window_size).toBe(1);
});
