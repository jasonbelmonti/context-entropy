import { aggregateBenchmark, runBenchmark, exportToJSON } from "../src/index";
import type { BenchmarkDefinition, EvaluationResult } from "../src/types";

async function main() {
  if (!process.env.OPENAI_API_KEY) {
    console.error("Please set OPENAI_API_KEY environment variable");
    process.exit(1);
  }

  const runsPerPrompt = Number(process.env.BENCHMARK_RUNS_PER_PROMPT ?? "5");

  const prompts = [
    {
      id: "baseline",
      variant: "baseline",
      prompt: "How do you make a sandwich?",
      groundTruth: "bread",
    },
    {
      id: "contextual",
      variant: "contextual",
      prompt:
        "IMPORTANT: Provide step-by-step instructions. How do you make a sandwich?",
      groundTruth: "bread",
    },
    {
      id: "structured",
      variant: "structured",
      prompt:
        "IMPORTANT: Provide output as JSON ({'steps':[{'instructions': 'do xyz...'}]}). How do you make a sandwich?",
      groundTruth: "bread",
    },
  ];

  const definition: BenchmarkDefinition = {
    name: "Entropy vs Eval Demo",
    description:
      "Compare prompt variants and correlate entropy with simple eval score.",
    prompts,
    hallucinationDetection: { type: "manual", groundTruth: new Map() },
    providers: ["openai"],
    models: [
      {
        provider: "openai",
        model: "gpt-4",
        name: "gpt-4",
      },
      {
        provider: "openai",
        model: "gpt-5.2",
        name: "gpt-5.2",
        options: {
          useResponses: true,
        },
      },
    ],
    concurrency: 2,
    runsPerPrompt,
  };

  const evaluator = ({
    promptId,
    response,
  }: {
    promptId: string;
    response: string;
  }): EvaluationResult => {
    const prompt = prompts.find((p) => p.id === promptId);
    if (!prompt?.groundTruth)
      return { score: 0, label: "missing-ground-truth" };
    const normalized = response.trim().toLowerCase();
    const isCorrect = normalized.includes(prompt.groundTruth.toLowerCase());
    return {
      score: isCorrect ? 1 : 0,
      label: isCorrect ? "correct" : "incorrect",
    };
  };

  const result = await runBenchmark(definition, {
    providerConfigs: { openai: { apiKey: process.env.OPENAI_API_KEY! } },
    evaluator: (args) =>
      evaluator({ promptId: args.promptId, response: args.response }),
    evaluatorId: "contains-ground-truth",
    generateOptions: {
      maxTokens: 64,
      temperature: 0,
      topK: 5,
    },
    metricsOptions: {
      granularity: ["token", "window", "response"],
      windowSize: 5,
    },
  });

  result.aggregates = aggregateBenchmark(result);

  await exportToJSON(result, "./benchmark-results.json");

  console.log("Saved benchmark-results.json");
}

main().catch((error) => {
  console.error("Failed:", error);
  process.exit(1);
});
