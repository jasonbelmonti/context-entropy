import { createProvider } from "../adapters";
import { computeMetrics } from "../metrics";
import type {
  BenchmarkDefinition,
  BenchmarkModel,
  BenchmarkResult,
  EvaluationResult,
  ResponseResult,
  MetricsOptions,
  GenerateOptions,
  LogProbsProvider,
} from "../types";

export interface EvaluatorArgs {
  promptId: string;
  prompt: string;
  variant?: string;
  response: string;
  provider: string;
  model: string;
  runIndex: number;
  metrics: ResponseResult["metrics"];
}

export type Evaluator = (args: EvaluatorArgs) => Promise<EvaluationResult | null> | EvaluationResult | null;

export interface RunBenchmarkOptions {
  providerConfigs: Record<string, { apiKey: string }>;
  evaluator?: Evaluator;
  evaluatorId?: string;
  metricsOptions?: MetricsOptions;
  generateOptions?: Partial<GenerateOptions>;
}

export async function runBenchmark(definition: BenchmarkDefinition, options: RunBenchmarkOptions): Promise<BenchmarkResult> {
  if (!definition.models || definition.models.length === 0) {
    throw new Error("BenchmarkDefinition.models is required for runBenchmark.");
  }

  const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const timestamp = Date.now();
  const runsPerPrompt = definition.runsPerPrompt ?? 1;
  const metricsOptions: MetricsOptions = options.metricsOptions ?? {
    granularity: ["token", "window", "response"],
    windowSize: 5,
  };

  const providers = createProviders(definition.models, options.providerConfigs);

  const tasks: Array<() => Promise<ResponseResult>> = [];
  for (const prompt of definition.prompts) {
    for (const model of definition.models) {
      for (let runIndex = 0; runIndex < runsPerPrompt; runIndex += 1) {
        tasks.push(async () => {
          const provider = providers.get(model.provider);
          if (!provider) {
            throw new Error(`No provider configured for ${model.provider}`);
          }

          const generateOptions: GenerateOptions = {
            model: model.model,
            ...(options.generateOptions ?? {}),
            ...(model.options ?? {}),
          };

          const response = await provider.generateWithLogProbs(prompt.prompt, generateOptions);
          const metrics = computeMetrics(response.tokens, metricsOptions);

          let evalScore: number | undefined;
          let evalLabel: string | undefined;
          let evalMetadata: Record<string, any> | undefined;

          if (options.evaluator) {
            const evalResult = await options.evaluator({
              promptId: prompt.id,
              prompt: prompt.prompt,
              variant: prompt.variant,
              response: response.content,
              provider: model.provider,
              model: model.model,
              runIndex,
              metrics,
            });
            if (evalResult) {
              evalScore = evalResult.score;
              evalLabel = evalResult.label;
              evalMetadata = evalResult.details;
            }
          }

          return {
            id: `resp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            promptId: prompt.id,
            prompt: prompt.prompt,
            variant: prompt.variant,
            provider: model.provider,
            model: model.model,
            runIndex,
            content: response.content,
            isHallucination: false,
            hallucinationScore: 0,
            evalScore,
            evalLabel,
            evalMetadata,
            generationMetadata: response.metadata,
            metrics,
          };
        });
      }
    }
  }

  const responses = await runWithConcurrency(tasks, definition.concurrency);

  return {
    runId,
    benchmarkName: definition.name,
    timestamp,
    runsPerPrompt,
    models: definition.models,
    evaluatorId: options.evaluatorId,
    responses,
  };
}

function createProviders(models: BenchmarkModel[], configs: Record<string, { apiKey: string }>): Map<string, LogProbsProvider> {
  const providers = new Map<string, LogProbsProvider>();
  for (const model of models) {
    if (!providers.has(model.provider)) {
      const config = configs[model.provider];
      if (!config) {
        throw new Error(`Missing provider config for ${model.provider}`);
      }
      providers.set(model.provider, createProvider(model.provider as any, config));
    }
  }
  return providers;
}

async function runWithConcurrency<T>(tasks: Array<() => Promise<T>>, concurrency: number): Promise<T[]> {
  const limit = Math.max(1, Math.floor(concurrency));
  const results: T[] = new Array(tasks.length);
  let index = 0;

  async function worker() {
    while (index < tasks.length) {
      const current = index;
      index += 1;
      results[current] = await tasks[current]();
    }
  }

  await Promise.all(new Array(limit).fill(0).map(() => worker()));
  return results;
}
