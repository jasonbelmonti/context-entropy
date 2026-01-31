import { test, expect } from "bun:test";
import { calculateGiniCoefficient } from "./gini";

test("calculateGiniCoefficient - uniform distribution", () => {
  const logprobs = [-1.386, -1.386, -1.386, -1.386];
  const result = calculateGiniCoefficient(logprobs);
  expect(result).toBeCloseTo(0, 2);
});

test("calculateGiniCoefficient - perfect inequality", () => {
  const logprobs = [0, -Infinity, -Infinity, -Infinity]; // One token p=1
  const result = calculateGiniCoefficient(logprobs);
  expect(result).toBeCloseTo(0.75, 2);
});

test("calculateGiniCoefficient - partial inequality", () => {
  const logprobs = [-0.105, -2.303]; // 0.9, 0.1
  const result = calculateGiniCoefficient(logprobs);
  expect(result).toBeGreaterThan(0);
  expect(result).toBeLessThan(1);
});
