import { test, expect } from "bun:test";
import type {
  GenerateOptions,
  TokenLogProb,
  LogProbsResponse,
  LogProbsProvider,
  TokenMetrics,
  WindowMetrics,
  ResponseMetrics,
  MetricsResult,
  MetricsOptions,
  BenchmarkPrompt,
  HallucinationStrategy,
  BenchmarkDefinition,
  BenchmarkResult,
  ResponseResult,
  BenchmarkModel,
  EvaluationResult,
  BenchmarkAggregate,
  AggregateStat,
} from './index';

test("adapter types are properly exported", () => {
  // Type-only test - if this compiles, the types are valid
  const options: GenerateOptions = {
    model: "test-model",
    temperature: 0.7,
    maxTokens: 100,
  };

  expect(options.model).toBe("test-model");

  const tokenLogProb: TokenLogProb = {
    token: "hello",
    logprob: -0.5,
    topAlternatives: [{ token: "hi", logprob: -1.2 }],
  };

  expect(tokenLogProb.token).toBe("hello");

  const response: LogProbsResponse = {
    content: "test content",
    tokens: [tokenLogProb],
    metadata: {
      model: "test-model",
      timestamp: Date.now(),
      tokenCount: 1,
      provider: "test-provider",
    },
  };

  expect(response.content).toBe("test content");
});

test("metrics types are properly exported", () => {
  const tokenMetrics: TokenMetrics = {
    position: 0,
    token: "test",
    logprob: -0.2,
    entropy: 1.5,
    perplexity: 2.0,
    normalizedEntropy: 0.75,
    variance: 0.1,
    topKMass: 0.9,
    klDivergence: 0.05,
    giniCoefficient: 0.3,
  };

  expect(tokenMetrics.position).toBe(0);

  const windowMetrics: WindowMetrics = {
    startPosition: 0,
    endPosition: 5,
    windowSize: 5,
    entropy: 1.5,
    perplexity: 2.0,
    normalizedEntropy: 0.75,
    variance: 0.1,
    topKMass: 0.9,
    klDivergence: 0.05,
    giniCoefficient: 0.3,
  };

  expect(windowMetrics.windowSize).toBe(5);

  const responseMetrics: ResponseMetrics = {
    tokenCount: 10,
    avgEntropy: 1.5,
    maxEntropy: 2.5,
    minEntropy: 0.5,
    stdDevEntropy: 0.3,
    entropy: 1.5,
    perplexity: 2.0,
    normalizedEntropy: 0.75,
    variance: 0.1,
    topKMass: 0.9,
    klDivergence: 0.05,
    giniCoefficient: 0.3,
  };

  expect(responseMetrics.tokenCount).toBe(10);

  const metricsResult: MetricsResult = {
    tokenLevel: [tokenMetrics],
    windowLevel: [windowMetrics],
    responseLevel: responseMetrics,
  };

  expect(metricsResult.tokenLevel).toHaveLength(1);

  const metricsOptions: MetricsOptions = {
    granularity: ['token', 'window', 'response'],
    windowSize: 5,
    metrics: ['entropy', 'perplexity'],
  };

  expect(metricsOptions.granularity).toContain('token');
});

test("benchmark types are properly exported", () => {
  const prompt: BenchmarkPrompt = {
    id: "test-1",
    prompt: "What is 2+2?",
    category: "math",
    groundTruth: "4",
    metadata: { difficulty: "easy" },
  };

  expect(prompt.id).toBe("test-1");

  const manualStrategy: HallucinationStrategy = {
    type: 'manual',
    groundTruth: new Map([["test-1", "4"]]),
  };

  expect(manualStrategy.type).toBe('manual');

  const factCheckStrategy: HallucinationStrategy = {
    type: 'fact-checking',
    validator: (response: string, groundTruth: string) => response === groundTruth,
  };

  expect(factCheckStrategy.type).toBe('fact-checking');

  const selfConsistencyStrategy: HallucinationStrategy = {
    type: 'self-consistency',
    iterations: 5,
    threshold: 0.8,
  };

  expect(selfConsistencyStrategy.type).toBe('self-consistency');

  const compositeStrategy: HallucinationStrategy = {
    type: 'composite',
    strategies: [manualStrategy, factCheckStrategy],
    weights: [0.5, 0.5],
  };

  expect(compositeStrategy.type).toBe('composite');

  const definition: BenchmarkDefinition = {
    name: "Test Benchmark",
    description: "A test benchmark",
    prompts: [prompt],
    hallucinationDetection: manualStrategy,
    providers: ["anthropic", "openai"],
    models: [
      {
        provider: "openai",
        model: "gpt-4",
        name: "gpt-4",
      },
    ],
    concurrency: 2,
  };

  expect(definition.name).toBe("Test Benchmark");

  const responseResult: ResponseResult = {
    id: "response-1",
    promptId: "test-1",
    prompt: "What is 2+2?",
    variant: "baseline",
    provider: "anthropic",
    model: "claude-3-5-sonnet",
    runIndex: 0,
    content: "4",
    isHallucination: false,
    hallucinationScore: 0.0,
    evalScore: 1,
    evalLabel: "correct",
    evalMetadata: { strict: true },
    metrics: {
      tokenLevel: [],
      windowLevel: [],
      responseLevel: {
        tokenCount: 1,
        avgEntropy: 0.5,
        maxEntropy: 0.5,
        minEntropy: 0.5,
        stdDevEntropy: 0.0,
        entropy: 0.5,
        perplexity: 1.5,
        normalizedEntropy: 0.5,
        variance: 0.0,
        topKMass: 1.0,
        klDivergence: 0.0,
        giniCoefficient: 0.0,
      },
    },
  };

  expect(responseResult.id).toBe("response-1");

  const result: BenchmarkResult = {
    runId: "run-1",
    benchmarkName: "Test Benchmark",
    timestamp: Date.now(),
    runsPerPrompt: 2,
    evaluatorId: "exact-match",
    aggregates: {
      byPrompt: [
        {
          promptId: "test-1",
          prompt: "What is 2+2?",
          variant: "baseline",
          provider: "anthropic",
          model: "claude-3-5-sonnet",
          runs: 1,
          eval: { avg: 1, stdDev: 0, min: 1, max: 1 },
          metrics: {
            entropy: { avg: 0.5, stdDev: 0, min: 0.5, max: 0.5 },
          },
        },
      ],
      correlations: { entropy: 1 },
    },
    responses: [responseResult],
  };

  expect(result.runId).toBe("run-1");

  const benchmarkModel: BenchmarkModel = {
    provider: "openai",
    model: "gpt-4",
    name: "gpt-4",
  };
  expect(benchmarkModel.provider).toBe("openai");

  const evaluationResult: EvaluationResult = { score: 1, label: "pass" };
  expect(evaluationResult.score).toBe(1);

  const aggregateStat: AggregateStat = { avg: 1, stdDev: 0, min: 1, max: 1 };
  expect(aggregateStat.avg).toBe(1);

  const aggregate: BenchmarkAggregate = {
    byPrompt: [],
    correlations: {},
  };
  expect(Array.isArray(aggregate.byPrompt)).toBe(true);
});

test("types support proper type narrowing for discriminated unions", () => {
  const strategy: HallucinationStrategy = {
    type: 'manual',
    groundTruth: new Map([["test", "value"]]),
  };

  // Type narrowing test
  if (strategy.type === 'manual') {
    expect(strategy.groundTruth).toBeInstanceOf(Map);
  }

  const factStrategy: HallucinationStrategy = {
    type: 'fact-checking',
    validator: (r: string, g: string) => r === g,
  };

  if (factStrategy.type === 'fact-checking') {
    expect(typeof factStrategy.validator).toBe('function');
  }
});
