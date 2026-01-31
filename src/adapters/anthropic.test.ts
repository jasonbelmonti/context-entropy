import { test, expect, mock } from "bun:test";
import { AnthropicAdapter } from "./anthropic";

test("AnthropicAdapter - basic generation", async () => {
  const mockGenerate = mock(async () => ({
    content: [
      {
        type: "text" as const,
        text: "Paris",
      },
    ],
    stop_reason: "end_turn" as const,
    model: "claude-sonnet-4-5-20250929",
  }));

  const adapter = new AnthropicAdapter({ apiKey: "test-key" });
  // Mock the internal client method
  (adapter as any).client.messages.create = mockGenerate;

  const result = await adapter.generateWithLogProbs("What is the capital of France?", {
    model: "claude-sonnet-4-5-20250929",
  });

  expect(result.content).toBe("Paris");
  expect(result.metadata.provider).toBe("anthropic");
  expect(result.metadata.model).toBe("claude-sonnet-4-5-20250929");
});
