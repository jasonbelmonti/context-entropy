import { test, expect } from "bun:test";
import { computeMetrics } from "./index";
import type { TokenLogProb } from "../types";

test("computeMetrics - token level only", () => {
  const tokens: TokenLogProb[] = [
    { token: "The", logprob: -0.1, topAlternatives: [{ token: "A", logprob: -2.3 }] },
    { token: "cat", logprob: -0.2, topAlternatives: [{ token: "dog", logprob: -1.5 }] },
    { token: "sat", logprob: -0.15, topAlternatives: [{ token: "stood", logprob: -1.8 }] },
  ];

  const result = computeMetrics(tokens, {
    granularity: ['token'],
    windowSize: 2,
  });

  expect(result.tokenLevel).toHaveLength(3);
  expect(result.tokenLevel[0].token).toBe("The");
  expect(result.tokenLevel[0].entropy).toBeGreaterThan(0);
  expect(result.windowLevel).toHaveLength(0);
});

test("computeMetrics - all granularities", () => {
  const tokens: TokenLogProb[] = [
    { token: "A", logprob: -0.693, topAlternatives: [{ token: "B", logprob: -0.693 }] },
    { token: "C", logprob: -0.693, topAlternatives: [{ token: "D", logprob: -0.693 }] },
    { token: "E", logprob: -0.693, topAlternatives: [{ token: "F", logprob: -0.693 }] },
  ];

  const result = computeMetrics(tokens, {
    granularity: ['token', 'window', 'response'],
    windowSize: 2,
  });

  expect(result.tokenLevel).toHaveLength(3);
  expect(result.windowLevel.length).toBeGreaterThan(0);
  expect(result.responseLevel.tokenCount).toBe(3);
});

test("computeMetrics - response only computes summaries", () => {
  const tokens: TokenLogProb[] = [
    { token: "A", logprob: -0.1, topAlternatives: [{ token: "B", logprob: -2.3 }] },
    { token: "C", logprob: -0.2, topAlternatives: [{ token: "D", logprob: -1.5 }] },
  ];

  const result = computeMetrics(tokens, {
    granularity: ["response"],
  });

  expect(result.tokenLevel).toHaveLength(0);
  expect(result.responseLevel.tokenCount).toBe(2);
  expect(result.responseLevel.avgEntropy).toBeGreaterThan(0);
});

test("computeMetrics - metrics selection limits outputs", () => {
  const tokens: TokenLogProb[] = [
    { token: "A", logprob: -0.1, topAlternatives: [{ token: "B", logprob: -2.3 }] },
  ];

  const result = computeMetrics(tokens, {
    granularity: ["token"],
    metrics: ["entropy"],
  });

  expect(result.tokenLevel).toHaveLength(1);
  expect(Number.isNaN(result.tokenLevel[0].perplexity)).toBe(true);
  expect(Number.isNaN(result.tokenLevel[0].normalizedEntropy)).toBe(true);
});
