import type { MetricsResult } from './metrics';

export interface BenchmarkPrompt {
  id: string;
  prompt: string;
  category?: string;
  groundTruth?: string;
  metadata?: Record<string, any>;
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
  concurrency: number;
}

export interface BenchmarkResult {
  runId: string;
  benchmarkName: string;
  timestamp: number;
  responses: ResponseResult[];
}

export interface ResponseResult {
  id: string;
  promptId: string;
  prompt?: string;
  provider: string;
  model: string;
  content: string;
  isHallucination: boolean;
  hallucinationScore: number;
  metrics: MetricsResult;
}
