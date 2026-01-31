import { test, expect } from "bun:test";
import { calculateNormalizedEntropy } from "./normalized";

test("calculateNormalizedEntropy - uniform distribution", () => {
  const entropy = 1.386; // log(4)
  const vocabularySize = 4;
  const result = calculateNormalizedEntropy(entropy, vocabularySize);
  expect(result).toBeCloseTo(1.0, 2);
});

test("calculateNormalizedEntropy - zero entropy", () => {
  const entropy = 0;
  const vocabularySize = 100;
  const result = calculateNormalizedEntropy(entropy, vocabularySize);
  expect(result).toBe(0);
});

test("calculateNormalizedEntropy - half max entropy", () => {
  const vocabularySize = 16;
  const maxEntropy = Math.log(vocabularySize);
  const entropy = maxEntropy / 2;
  const result = calculateNormalizedEntropy(entropy, vocabularySize);
  expect(result).toBeCloseTo(0.5, 2);
});
