import { test, expect } from "bun:test";
import { createProvider, computeMetrics } from "./index";

test("SDK exports - createProvider", () => {
  const provider = createProvider("openai", { apiKey: "test" });
  expect(provider.name).toBe("openai");
});

test("SDK exports - computeMetrics", () => {
  const result = computeMetrics(
    [{ token: "test", logprob: -1, topAlternatives: [] }],
    { granularity: ["token"] }
  );
  expect(result.tokenLevel).toHaveLength(1);
});
