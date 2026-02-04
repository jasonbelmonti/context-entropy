import type { GenerateOptions, LogProbsResponse } from "./adapter";
import type { MetricsResult } from "./metrics";

export interface BenchmarkPrompt {
  id: string;
  prompt: string;
  category?: string;
  variant?: string;
  groundTruth?: string;
  metadata?: Record<string, any>;
}

export interface BenchmarkModel {
  provider: string;
  model: string;
  name?: string;
  options?: Partial<GenerateOptions>;
}

export interface EvaluationResult {
  score: number;
  label?: string;
  details?: Record<string, any>;
}

export type HallucinationStrategy =
  | { type: 'manual'; groundTruth: Map<string, string> }
  | { type: 'fact-checking'; validator: (response: string, groundTruth: string) => boolean }
  | { type: 'self-consistency'; iterations: number; threshold: number }
  | { type: 'composite'; strategies: HallucinationStrategy[]; weights: number[] };

export interface BenchmarkDefinition {
  name: string;
  description: string;
  prompts: BenchmarkPrompt[];
  hallucinationDetection: HallucinationStrategy;
  providers: string[];
  models?: BenchmarkModel[];
  concurrency: number;
  runsPerPrompt?: number;
}

export interface BenchmarkResult {
  runId: string;
  benchmarkName: string;
  timestamp: number;
  runsPerPrompt?: number;
  models?: BenchmarkModel[];
  evaluatorId?: string;
  responses: ResponseResult[];
  aggregates?: BenchmarkAggregate;
}

export interface ResponseResult {
  id: string;
  promptId: string;
  prompt?: string;
  variant?: string;
  provider: string;
  model: string;
  runIndex?: number;
  content: string;
  isHallucination: boolean;
  hallucinationScore: number;
  evalScore?: number;
  evalLabel?: string;
  evalMetadata?: Record<string, any>;
  generationMetadata?: LogProbsResponse["metadata"];
  metrics: MetricsResult;
}

export interface BenchmarkAggregate {
  byPrompt: Array<{
    promptId: string;
    prompt?: string;
    variant?: string;
    provider: string;
    model: string;
    runs: number;
    eval?: AggregateStat;
    metrics: Record<string, AggregateStat>;
  }>;
  correlations: Record<string, number>;
}

export interface AggregateStat {
  avg: number;
  stdDev: number;
  min: number;
  max: number;
}
