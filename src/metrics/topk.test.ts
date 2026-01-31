import { test, expect } from "bun:test";
import { calculateTopKMass } from "./topk";

test("calculateTopKMass - all probability in top-k", () => {
  const logprobs = [-0.105, -2.303]; // 0.9, 0.1
  const k = 2;
  const result = calculateTopKMass(logprobs, k);
  expect(result).toBeCloseTo(1.0, 2);
});

test("calculateTopKMass - partial mass in top-k", () => {
  const logprobs = [-0.693, -0.693, -2.303, -2.303]; // 0.5, 0.5, 0.1, 0.1 (not normalized)
  const k = 2;
  const result = calculateTopKMass(logprobs, k);
  expect(result).toBeCloseTo(1.0, 1); // Top 2 should have most mass
});

test("calculateTopKMass - k=1", () => {
  const logprobs = [-0.105, -2.303]; // 0.9, 0.1
  const k = 1;
  const result = calculateTopKMass(logprobs, k);
  expect(result).toBeCloseTo(0.9, 2);
});
