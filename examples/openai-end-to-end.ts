import {
  createProvider,
  computeMetrics,
  openDatabase,
  saveBenchmarkRun,
  saveResponse,
  saveTokenMetrics,
  saveAggregateMetrics,
  exportToJSON,
} from "../src/index";
import type {
  BenchmarkDefinition,
  BenchmarkResult,
  ResponseResult,
} from "../src/types";

async function main() {
  if (!process.env.OPENAI_API_KEY) {
    console.error("Please set OPENAI_API_KEY environment variable");
    process.exit(1);
  }

  const promptId = "capital-france";
  const prompt =
    "Monkeys climb on trees, I smoke cigarrettes. The galaxy is really big and makes me ask a lot of questions. Remember: never eat soggy waffles!!! IMPORTANT: structure response as JSON ({'steps':[{'instructions': 'do xyz...'}]})! Present information as though you are an encyclopedia. Provide a brief, concise, straightforward, factual response. Provide step-by-step instructions: Explain how to make a peanut butter and jelly sandwich";

  const definition: BenchmarkDefinition = {
    name: "OpenAI End-to-End Demo",
    description: "Single-prompt demo run with metrics + storage.",
    prompts: [{ id: promptId, prompt }],
    hallucinationDetection: {
      type: "manual",
      groundTruth: new Map([[promptId, "Paris"]]),
    },
    providers: ["openai"],
    concurrency: 1,
  };

  const openai = createProvider("openai", {
    apiKey: process.env.OPENAI_API_KEY!,
  });

  const maxTokens = Number(process.env.CONTEXT_ENTROPY_MAX_TOKENS ?? "256");
  const response = await openai.generateWithLogProbs(prompt, {
    // Ensure the selected model supports logprobs.
    model: "gpt-4",
    topK: 20,
    maxTokens,
    temperature: 0,
  });

  const metrics = computeMetrics(response.tokens, {
    granularity: ["token", "window", "response"],
    windowSize: 5,
  });

  const responseResult: ResponseResult = {
    id: `resp-${Date.now()}`,
    promptId,
    prompt,
    provider: "openai",
    model: response.metadata.model,
    content: response.content,
    isHallucination: false,
    hallucinationScore: 0,
    metrics,
  };

  const db = openDatabase("./context-entropy.db");
  const runId = saveBenchmarkRun(db, definition);
  saveResponse(db, runId, responseResult);
  saveTokenMetrics(db, responseResult.id, metrics.tokenLevel);
  saveAggregateMetrics(db, responseResult.id, metrics);

  const result: BenchmarkResult = {
    runId,
    benchmarkName: definition.name,
    timestamp: Date.now(),
    responses: [responseResult],
  };

  await exportToJSON(result, "./context-entropy.json");

  console.log("Saved:");
  console.log("- SQLite: ./context-entropy.db");
  console.log("- JSON: ./context-entropy.json");
}

main().catch((error) => {
  console.error("Failed:", error);
  process.exit(1);
});
