import { test, expect } from "bun:test";
import { createProvider } from "./index";
import { AnthropicAdapter } from "./anthropic";
import { OpenAIAdapter } from "./openai";

test("createProvider - anthropic", () => {
  const provider = createProvider("anthropic", { apiKey: "test" });
  expect(provider).toBeInstanceOf(AnthropicAdapter);
  expect(provider.name).toBe("anthropic");
});

test("createProvider - openai", () => {
  const provider = createProvider("openai", { apiKey: "test" });
  expect(provider).toBeInstanceOf(OpenAIAdapter);
  expect(provider.name).toBe("openai");
});

test("createProvider - unknown throws", () => {
  expect(() => createProvider("unknown" as any, {})).toThrow();
});
