import { test, expect } from "bun:test";
import { calculateEntropy } from "./entropy";

test("calculateEntropy - uniform distribution", () => {
  const logprobs = [-1.386, -1.386, -1.386, -1.386]; // log(0.25) for 4 equal probs
  const result = calculateEntropy(logprobs);
  expect(result).toBeCloseTo(1.386, 2); // log(4)
});

test("calculateEntropy - certain distribution", () => {
  const logprobs = [0, -Infinity, -Infinity, -Infinity]; // p=1 for first token
  const result = calculateEntropy(logprobs);
  expect(result).toBe(0);
});

test("calculateEntropy - skewed distribution", () => {
  const logprobs = [-0.105, -2.303]; // log(0.9) and log(0.1)
  const result = calculateEntropy(logprobs);
  expect(result).toBeCloseTo(0.325, 2);
});
