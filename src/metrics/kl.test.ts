import { test, expect } from "bun:test";
import { calculateKLDivergenceFromUniform } from "./kl";

test("calculateKLDivergenceFromUniform - uniform distribution", () => {
  const logprobs = [-1.386, -1.386, -1.386, -1.386]; // log(0.25) each
  const result = calculateKLDivergenceFromUniform(logprobs);
  expect(result).toBeCloseTo(0, 2);
});

test("calculateKLDivergenceFromUniform - certain distribution", () => {
  const logprobs = [0, -Infinity, -Infinity, -Infinity]; // p=1, 0, 0, 0
  const result = calculateKLDivergenceFromUniform(logprobs);
  expect(result).toBeGreaterThan(0);
});

test("calculateKLDivergenceFromUniform - skewed distribution", () => {
  const logprobs = [-0.105, -2.303]; // 0.9, 0.1
  const result = calculateKLDivergenceFromUniform(logprobs);
  expect(result).toBeGreaterThan(0);
});
