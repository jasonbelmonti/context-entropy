import { test, expect } from "bun:test";
import { calculatePerplexity } from "./perplexity";

test("calculatePerplexity - from entropy", () => {
  const entropy = 1.386; // log(4)
  const result = calculatePerplexity(entropy);
  expect(result).toBeCloseTo(4, 1);
});

test("calculatePerplexity - zero entropy", () => {
  const entropy = 0;
  const result = calculatePerplexity(entropy);
  expect(result).toBe(1);
});

test("calculatePerplexity - high entropy", () => {
  const entropy = 6.907; // log(1000)
  const result = calculatePerplexity(entropy);
  expect(result).toBeCloseTo(1000, -1);
});
