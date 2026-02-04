import { test, expect } from "bun:test";
import { aggregateBenchmark } from "./aggregate";
import type { BenchmarkResult } from "../types";

test("aggregateBenchmark computes per-prompt stats and correlations", () => {
  const result: BenchmarkResult = {
    runId: "run-1",
    benchmarkName: "Test",
    timestamp: Date.now(),
    responses: [
      {
        id: "r1",
        promptId: "p1",
        prompt: "Prompt",
        variant: "v1",
        provider: "openai",
        model: "gpt-4",
        content: "A",
        isHallucination: false,
        hallucinationScore: 0,
        evalScore: 1,
        metrics: {
          tokenLevel: [],
          windowLevel: [],
          responseLevel: {
            tokenCount: 1,
            avgEntropy: 0.2,
            maxEntropy: 0.2,
            minEntropy: 0.2,
            stdDevEntropy: 0,
            entropy: 0.2,
            perplexity: 1.22,
            normalizedEntropy: 0.1,
            variance: 0.02,
            topKMass: 0.9,
            klDivergence: 0.5,
            giniCoefficient: 0.8,
          },
        },
      },
      {
        id: "r2",
        promptId: "p1",
        prompt: "Prompt",
        variant: "v1",
        provider: "openai",
        model: "gpt-4",
        content: "B",
        isHallucination: false,
        hallucinationScore: 0,
        evalScore: 0,
        metrics: {
          tokenLevel: [],
          windowLevel: [],
          responseLevel: {
            tokenCount: 1,
            avgEntropy: 0.4,
            maxEntropy: 0.4,
            minEntropy: 0.4,
            stdDevEntropy: 0,
            entropy: 0.4,
            perplexity: 1.49,
            normalizedEntropy: 0.2,
            variance: 0.03,
            topKMass: 0.8,
            klDivergence: 0.3,
            giniCoefficient: 0.6,
          },
        },
      },
    ],
  };

  const aggregate = aggregateBenchmark(result);

  expect(aggregate.byPrompt).toHaveLength(1);
  expect(aggregate.byPrompt[0].runs).toBe(2);
  expect(aggregate.byPrompt[0].eval?.avg).toBeCloseTo(0.5, 5);
  expect(typeof aggregate.correlations.entropy).toBe("number");
});
