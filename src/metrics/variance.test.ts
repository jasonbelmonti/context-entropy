import { test, expect } from "bun:test";
import { calculateVariance } from "./variance";

test("calculateVariance - uniform distribution", () => {
  const logprobs = [-1.386, -1.386, -1.386, -1.386];
  const result = calculateVariance(logprobs);
  expect(result).toBeCloseTo(0, 5);
});

test("calculateVariance - high variance", () => {
  const logprobs = [0, -10, -10, -10]; // One very likely, others unlikely
  const result = calculateVariance(logprobs);
  expect(result).toBeGreaterThan(0);
});

test("calculateVariance - known variance", () => {
  const logprobs = [-0.693, -0.693]; // log(0.5), log(0.5)
  const result = calculateVariance(logprobs);
  expect(result).toBeCloseTo(0, 5);
});
