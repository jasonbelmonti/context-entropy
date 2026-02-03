import { test, expect } from "bun:test";
import { AnthropicAdapter } from "./anthropic";

test("AnthropicAdapter - generateWithLogProbs not supported", async () => {
  const adapter = new AnthropicAdapter({ apiKey: "test-key" });

  await expect(
    adapter.generateWithLogProbs("What is the capital of France?", {
      model: "claude-sonnet-4-5-20250929",
    })
  ).rejects.toThrow("not supported");
});
