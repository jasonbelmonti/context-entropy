import { test, expect, mock } from "bun:test";
import { OpenAIAdapter } from "./openai";

test("OpenAIAdapter - basic generation with logprobs", async () => {
  const mockGenerate = mock(async () => ({
    choices: [
      {
        message: {
          content: "Paris",
          role: "assistant" as const,
        },
        logprobs: {
          content: [
            {
              token: "Paris",
              logprob: -0.1,
              top_logprobs: [
                { token: "Paris", logprob: -0.1 },
                { token: "France", logprob: -2.3 },
              ],
            },
          ],
        },
      },
    ],
    model: "gpt-4",
  }));

  const adapter = new OpenAIAdapter({ apiKey: "test-key" });
  (adapter as any).client.chat.completions.create = mockGenerate;

  const result = await adapter.generateWithLogProbs("What is the capital of France?", {
    model: "gpt-4",
    topK: 5,
  });

  expect(result.content).toBe("Paris");
  expect(result.tokens).toHaveLength(1);
  expect(result.tokens[0].logprob).toBe(-0.1);
  expect(result.tokens[0].topAlternatives).toHaveLength(1);
});

test("OpenAIAdapter - uses max_completion_tokens for gpt-5 models", async () => {
  let captured: any;
  const mockGenerate = mock(async (payload: any) => {
    captured = payload;
    return {
      choices: [
        {
          message: {
            content: "Paris",
            role: "assistant" as const,
          },
          logprobs: {
            content: [
              {
                token: "Paris",
                logprob: -0.1,
                top_logprobs: [
                  { token: "Paris", logprob: -0.1 },
                  { token: "France", logprob: -2.3 },
                ],
              },
            ],
          },
        },
      ],
      model: "gpt-5.2",
    };
  });

  const adapter = new OpenAIAdapter({ apiKey: "test-key" });
  (adapter as any).client.chat.completions.create = mockGenerate;

  await adapter.generateWithLogProbs("What is the capital of France?", {
    model: "gpt-5.2",
    topK: 5,
    maxTokens: 42,
  });

  expect(captured.max_completion_tokens).toBe(42);
  expect(captured.max_tokens).toBeUndefined();
});

test("OpenAIAdapter - clamps top_logprobs to 5", async () => {
  let captured: any;
  const mockGenerate = mock(async (payload: any) => {
    captured = payload;
    return {
      choices: [
        {
          message: {
            content: "Paris",
            role: "assistant" as const,
          },
          logprobs: {
            content: [
              {
                token: "Paris",
                logprob: -0.1,
                top_logprobs: [
                  { token: "Paris", logprob: -0.1 },
                  { token: "France", logprob: -2.3 },
                ],
              },
            ],
          },
        },
      ],
      model: "gpt-4",
    };
  });

  const adapter = new OpenAIAdapter({ apiKey: "test-key" });
  (adapter as any).client.chat.completions.create = mockGenerate;

  await adapter.generateWithLogProbs("What is the capital of France?", {
    model: "gpt-4",
    topK: 20,
    maxTokens: 10,
  });

  expect(captured.top_logprobs).toBe(5);
});
