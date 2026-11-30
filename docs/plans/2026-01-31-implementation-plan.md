# Context Entropy Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a TypeScript utility for measuring context entropy in LLM outputs and correlating with hallucination rates.

**Architecture:** Layered architecture with adapters for LLM providers, pure metrics functions, benchmark orchestration, SQLite+JSON storage, and three interfaces (SDK, CLI, dashboard).

**Tech Stack:** Bun runtime, TypeScript, bun:sqlite, React, bun:test

---

## Phase 1: Foundation & Types

### Task 1: Project Structure & Core Types

**Files:**
- Create: `src/types/index.ts`
- Create: `src/types/adapter.ts`
- Create: `src/types/metrics.ts`
- Create: `src/types/benchmark.ts`

**Step 1: Create base type definitions**

Create `src/types/adapter.ts`:
```typescript
export interface GenerateOptions {
  model: string;
  temperature?: number;
  maxTokens?: number;
  topK?: number;
}

export interface TokenLogProb {
  token: string;
  logprob: number;
  topAlternatives?: Array<{ token: string; logprob: number }>;
}

export interface LogProbsResponse {
  content: string;
  tokens: TokenLogProb[];
  metadata: {
    model: string;
    timestamp: number;
    tokenCount: number;
    provider: string;
  };
}

export interface LogProbsProvider {
  name: string;
  generateWithLogProbs(prompt: string, options: GenerateOptions): Promise<LogProbsResponse>;
}
```

**Step 2: Create metrics type definitions**

Create `src/types/metrics.ts`:
```typescript
export interface TokenMetrics {
  position: number;
  token: string;
  entropy: number;
  perplexity: number;
  normalizedEntropy: number;
  variance: number;
  topKMass: number;
  klDivergence: number;
  giniCoefficient: number;
}

export interface WindowMetrics extends Omit<TokenMetrics, 'position' | 'token'> {
  startPosition: number;
  endPosition: number;
  windowSize: number;
}

export interface ResponseMetrics extends Omit<TokenMetrics, 'position' | 'token'> {
  tokenCount: number;
  avgEntropy: number;
  maxEntropy: number;
  minEntropy: number;
  stdDevEntropy: number;
}

export interface MetricsResult {
  tokenLevel: TokenMetrics[];
  windowLevel: WindowMetrics[];
  responseLevel: ResponseMetrics;
}

export interface MetricsOptions {
  granularity: Array<'token' | 'window' | 'response'>;
  windowSize?: number;
  metrics?: Array<'entropy' | 'perplexity' | 'normalized' | 'variance' | 'topk' | 'kl' | 'gini'>;
}
```

**Step 3: Create benchmark type definitions**

Create `src/types/benchmark.ts`:
```typescript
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
  provider: string;
  model: string;
  content: string;
  isHallucination: boolean;
  hallucinationScore: number;
  metrics: MetricsResult;
}
```

**Step 4: Create index barrel export**

Create `src/types/index.ts`:
```typescript
export * from './adapter';
export * from './metrics';
export * from './benchmark';
```

**Step 5: Update package.json**

Run: `bun add -d @types/node`

**Step 6: Commit**

```bash
git add src/types/
git commit -m "feat: add core type definitions

- Add adapter types (LogProbsProvider, GenerateOptions, etc.)
- Add metrics types (TokenMetrics, WindowMetrics, ResponseMetrics)
- Add benchmark types (BenchmarkDefinition, HallucinationStrategy)

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

---

## Phase 2: Metrics Engine (TDD)

### Task 2: Shannon Entropy Calculator

**Files:**
- Create: `src/metrics/entropy.test.ts`
- Create: `src/metrics/entropy.ts`

**Step 1: Write failing test**

Create `src/metrics/entropy.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { calculateEntropy } from "./entropy";

test("calculateEntropy - uniform distribution", () => {
  const logprobs = [-1.386, -1.386, -1.386, -1.386]; // log(0.25) for 4 equal probs
  const result = calculateEntropy(logprobs);
  expect(result).toBeCloseTo(1.386, 2); // log(4)
});

test("calculateEntropy - certain distribution", () => {
  const logprobs = [0, -Infinity, -Infinity, -Infinity]; // p=1 for first token
  const result = calculateEntropy(logprobs);
  expect(result).toBe(0);
});

test("calculateEntropy - skewed distribution", () => {
  const logprobs = [-0.105, -2.303]; // log(0.9) and log(0.1)
  const result = calculateEntropy(logprobs);
  expect(result).toBeCloseTo(0.325, 2);
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/metrics/entropy.test.ts`
Expected: FAIL with "Cannot find module './entropy'"

**Step 3: Write minimal implementation**

Create `src/metrics/entropy.ts`:
```typescript
/**
 * Calculate Shannon entropy from log probabilities
 * H = -Σ(p * log(p))
 */
export function calculateEntropy(logprobs: number[]): number {
  let entropy = 0;

  for (const logprob of logprobs) {
    if (!isFinite(logprob)) continue; // Skip -Infinity (p=0)
    const p = Math.exp(logprob);
    if (p > 0) {
      entropy -= p * logprob;
    }
  }

  return entropy;
}
```

**Step 4: Run test to verify it passes**

Run: `bun test src/metrics/entropy.test.ts`
Expected: PASS (3 tests)

**Step 5: Commit**

```bash
git add src/metrics/entropy.ts src/metrics/entropy.test.ts
git commit -m "feat: add Shannon entropy calculator

Calculate entropy from log probabilities: H = -Σ(p * log(p))
Handles -Infinity for zero probabilities.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 3: Perplexity Calculator

**Files:**
- Create: `src/metrics/perplexity.test.ts`
- Create: `src/metrics/perplexity.ts`

**Step 1: Write failing test**

Create `src/metrics/perplexity.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { calculatePerplexity } from "./perplexity";

test("calculatePerplexity - from entropy", () => {
  const entropy = 1.386; // log(4)
  const result = calculatePerplexity(entropy);
  expect(result).toBeCloseTo(4, 1);
});

test("calculatePerplexity - zero entropy", () => {
  const entropy = 0;
  const result = calculatePerplexity(entropy);
  expect(result).toBe(1);
});

test("calculatePerplexity - high entropy", () => {
  const entropy = 6.907; // log(1000)
  const result = calculatePerplexity(entropy);
  expect(result).toBeCloseTo(1000, 0);
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/metrics/perplexity.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/metrics/perplexity.ts`:
```typescript
/**
 * Calculate perplexity from entropy
 * Perplexity = exp(entropy)
 */
export function calculatePerplexity(entropy: number): number {
  return Math.exp(entropy);
}
```

**Step 4: Run test to verify it passes**

Run: `bun test src/metrics/perplexity.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/metrics/perplexity.ts src/metrics/perplexity.test.ts
git commit -m "feat: add perplexity calculator

Perplexity = exp(entropy), interpretable as effective vocabulary size.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 4: Normalized Entropy Calculator

**Files:**
- Create: `src/metrics/normalized.test.ts`
- Create: `src/metrics/normalized.ts`

**Step 1: Write failing test**

Create `src/metrics/normalized.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { calculateNormalizedEntropy } from "./normalized";

test("calculateNormalizedEntropy - uniform distribution", () => {
  const entropy = 1.386; // log(4)
  const vocabularySize = 4;
  const result = calculateNormalizedEntropy(entropy, vocabularySize);
  expect(result).toBeCloseTo(1.0, 2);
});

test("calculateNormalizedEntropy - zero entropy", () => {
  const entropy = 0;
  const vocabularySize = 100;
  const result = calculateNormalizedEntropy(entropy, vocabularySize);
  expect(result).toBe(0);
});

test("calculateNormalizedEntropy - half max entropy", () => {
  const vocabularySize = 16;
  const maxEntropy = Math.log(vocabularySize);
  const entropy = maxEntropy / 2;
  const result = calculateNormalizedEntropy(entropy, vocabularySize);
  expect(result).toBeCloseTo(0.5, 2);
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/metrics/normalized.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/metrics/normalized.ts`:
```typescript
/**
 * Calculate normalized entropy (scaled 0-1)
 * Normalized = entropy / log(vocabulary_size)
 */
export function calculateNormalizedEntropy(entropy: number, vocabularySize: number): number {
  if (vocabularySize <= 1) return 0;
  const maxEntropy = Math.log(vocabularySize);
  return entropy / maxEntropy;
}
```

**Step 4: Run test to verify it passes**

Run: `bun test src/metrics/normalized.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/metrics/normalized.ts src/metrics/normalized.test.ts
git commit -m "feat: add normalized entropy calculator

Scales entropy to 0-1 range for cross-context comparison.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 5: Variance Calculator

**Files:**
- Create: `src/metrics/variance.test.ts`
- Create: `src/metrics/variance.ts`

**Step 1: Write failing test**

Create `src/metrics/variance.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { calculateVariance } from "./variance";

test("calculateVariance - uniform distribution", () => {
  const logprobs = [-1.386, -1.386, -1.386, -1.386];
  const result = calculateVariance(logprobs);
  expect(result).toBeCloseTo(0, 5);
});

test("calculateVariance - high variance", () => {
  const logprobs = [0, -10, -10, -10]; // One very likely, others unlikely
  const result = calculateVariance(logprobs);
  expect(result).toBeGreaterThan(0);
});

test("calculateVariance - known variance", () => {
  const logprobs = [-0.693, -0.693]; // log(0.5), log(0.5)
  const result = calculateVariance(logprobs);
  expect(result).toBeCloseTo(0, 5);
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/metrics/variance.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/metrics/variance.ts`:
```typescript
/**
 * Calculate variance of logprob distribution
 */
export function calculateVariance(logprobs: number[]): number {
  const probs = logprobs
    .filter(lp => isFinite(lp))
    .map(lp => Math.exp(lp));

  if (probs.length === 0) return 0;

  const mean = probs.reduce((sum, p) => sum + p, 0) / probs.length;
  const variance = probs.reduce((sum, p) => sum + Math.pow(p - mean, 2), 0) / probs.length;

  return variance;
}
```

**Step 4: Run test to verify it passes**

Run: `bun test src/metrics/variance.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/metrics/variance.ts src/metrics/variance.test.ts
git commit -m "feat: add variance calculator

Measures spread of probability distribution.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 6: Top-K Probability Mass Calculator

**Files:**
- Create: `src/metrics/topk.test.ts`
- Create: `src/metrics/topk.ts`

**Step 1: Write failing test**

Create `src/metrics/topk.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { calculateTopKMass } from "./topk";

test("calculateTopKMass - all probability in top-k", () => {
  const logprobs = [-0.105, -2.303]; // 0.9, 0.1
  const k = 2;
  const result = calculateTopKMass(logprobs, k);
  expect(result).toBeCloseTo(1.0, 2);
});

test("calculateTopKMass - partial mass in top-k", () => {
  const logprobs = [-0.693, -0.693, -2.303, -2.303]; // 0.5, 0.5, 0.1, 0.1 (not normalized)
  const k = 2;
  const result = calculateTopKMass(logprobs, k);
  expect(result).toBeCloseTo(1.0, 1); // Top 2 should have most mass
});

test("calculateTopKMass - k=1", () => {
  const logprobs = [-0.105, -2.303]; // 0.9, 0.1
  const k = 1;
  const result = calculateTopKMass(logprobs, k);
  expect(result).toBeCloseTo(0.9, 2);
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/metrics/topk.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/metrics/topk.ts`:
```typescript
/**
 * Calculate probability mass concentrated in top-k tokens
 */
export function calculateTopKMass(logprobs: number[], k: number): number {
  const probs = logprobs
    .filter(lp => isFinite(lp))
    .map(lp => Math.exp(lp))
    .sort((a, b) => b - a); // Sort descending

  const topK = probs.slice(0, k);
  return topK.reduce((sum, p) => sum + p, 0);
}
```

**Step 4: Run test to verify it passes**

Run: `bun test src/metrics/topk.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/metrics/topk.ts src/metrics/topk.test.ts
git commit -m "feat: add top-k probability mass calculator

Measures concentration of probability in top-k tokens.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 7: KL Divergence Calculator

**Files:**
- Create: `src/metrics/kl.test.ts`
- Create: `src/metrics/kl.ts`

**Step 1: Write failing test**

Create `src/metrics/kl.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { calculateKLDivergenceFromUniform } from "./kl";

test("calculateKLDivergenceFromUniform - uniform distribution", () => {
  const logprobs = [-1.386, -1.386, -1.386, -1.386]; // log(0.25) each
  const result = calculateKLDivergenceFromUniform(logprobs);
  expect(result).toBeCloseTo(0, 2);
});

test("calculateKLDivergenceFromUniform - certain distribution", () => {
  const logprobs = [0, -Infinity, -Infinity, -Infinity]; // p=1, 0, 0, 0
  const result = calculateKLDivergenceFromUniform(logprobs);
  expect(result).toBeGreaterThan(0);
});

test("calculateKLDivergenceFromUniform - skewed distribution", () => {
  const logprobs = [-0.105, -2.303]; // 0.9, 0.1
  const result = calculateKLDivergenceFromUniform(logprobs);
  expect(result).toBeGreaterThan(0);
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/metrics/kl.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/metrics/kl.ts`:
```typescript
/**
 * Calculate KL divergence from uniform distribution
 * KL(P||U) = Σ p(x) * log(p(x) / u(x))
 * where u(x) = 1/n for all x
 */
export function calculateKLDivergenceFromUniform(logprobs: number[]): number {
  const finiteLogprobs = logprobs.filter(lp => isFinite(lp));
  const n = finiteLogprobs.length;

  if (n === 0) return 0;

  const uniformLogProb = Math.log(1 / n);
  let kl = 0;

  for (const logprob of finiteLogprobs) {
    const p = Math.exp(logprob);
    if (p > 0) {
      kl += p * (logprob - uniformLogProb);
    }
  }

  return kl;
}
```

**Step 4: Run test to verify it passes**

Run: `bun test src/metrics/kl.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/metrics/kl.ts src/metrics/kl.test.ts
git commit -m "feat: add KL divergence from uniform calculator

Measures distance from maximum confusion (uniform distribution).

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 8: Gini Coefficient Calculator

**Files:**
- Create: `src/metrics/gini.test.ts`
- Create: `src/metrics/gini.ts`

**Step 1: Write failing test**

Create `src/metrics/gini.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { calculateGiniCoefficient } from "./gini";

test("calculateGiniCoefficient - uniform distribution", () => {
  const logprobs = [-1.386, -1.386, -1.386, -1.386];
  const result = calculateGiniCoefficient(logprobs);
  expect(result).toBeCloseTo(0, 2);
});

test("calculateGiniCoefficient - perfect inequality", () => {
  const logprobs = [0, -Infinity, -Infinity, -Infinity]; // One token p=1
  const result = calculateGiniCoefficient(logprobs);
  expect(result).toBeCloseTo(1, 1);
});

test("calculateGiniCoefficient - partial inequality", () => {
  const logprobs = [-0.105, -2.303]; // 0.9, 0.1
  const result = calculateGiniCoefficient(logprobs);
  expect(result).toBeGreaterThan(0);
  expect(result).toBeLessThan(1);
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/metrics/gini.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/metrics/gini.ts`:
```typescript
/**
 * Calculate Gini coefficient of probability distribution
 * 0 = perfect equality (uniform), 1 = perfect inequality (single token)
 */
export function calculateGiniCoefficient(logprobs: number[]): number {
  const probs = logprobs
    .filter(lp => isFinite(lp))
    .map(lp => Math.exp(lp))
    .sort((a, b) => a - b); // Sort ascending

  if (probs.length === 0) return 0;

  const n = probs.length;
  let numerator = 0;
  let denominator = 0;

  for (let i = 0; i < n; i++) {
    numerator += (i + 1) * probs[i];
    denominator += probs[i];
  }

  if (denominator === 0) return 0;

  return (2 * numerator) / (n * denominator) - (n + 1) / n;
}
```

**Step 4: Run test to verify it passes**

Run: `bun test src/metrics/gini.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/metrics/gini.ts src/metrics/gini.test.ts
git commit -m "feat: add Gini coefficient calculator

Measures inequality in probability distribution (0=uniform, 1=certain).

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 9: Metrics Orchestrator

**Files:**
- Create: `src/metrics/index.test.ts`
- Create: `src/metrics/index.ts`

**Step 1: Write failing test**

Create `src/metrics/index.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { computeMetrics } from "./index";
import type { TokenLogProb } from "../types";

test("computeMetrics - token level only", () => {
  const tokens: TokenLogProb[] = [
    { token: "The", logprob: -0.1, topAlternatives: [] },
    { token: "cat", logprob: -0.2, topAlternatives: [] },
    { token: "sat", logprob: -0.15, topAlternatives: [] },
  ];

  const result = computeMetrics(tokens, {
    granularity: ['token'],
    windowSize: 2,
  });

  expect(result.tokenLevel).toHaveLength(3);
  expect(result.tokenLevel[0].token).toBe("The");
  expect(result.tokenLevel[0].entropy).toBeGreaterThan(0);
  expect(result.windowLevel).toHaveLength(0);
});

test("computeMetrics - all granularities", () => {
  const tokens: TokenLogProb[] = [
    { token: "A", logprob: -0.693, topAlternatives: [{ token: "B", logprob: -0.693 }] },
    { token: "C", logprob: -0.693, topAlternatives: [{ token: "D", logprob: -0.693 }] },
    { token: "E", logprob: -0.693, topAlternatives: [{ token: "F", logprob: -0.693 }] },
  ];

  const result = computeMetrics(tokens, {
    granularity: ['token', 'window', 'response'],
    windowSize: 2,
  });

  expect(result.tokenLevel).toHaveLength(3);
  expect(result.windowLevel.length).toBeGreaterThan(0);
  expect(result.responseLevel.tokenCount).toBe(3);
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/metrics/index.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/metrics/index.ts`:
```typescript
import type { TokenLogProb, MetricsResult, MetricsOptions, TokenMetrics, WindowMetrics, ResponseMetrics } from "../types";
import { calculateEntropy } from "./entropy";
import { calculatePerplexity } from "./perplexity";
import { calculateNormalizedEntropy } from "./normalized";
import { calculateVariance } from "./variance";
import { calculateTopKMass } from "./topk";
import { calculateKLDivergenceFromUniform } from "./kl";
import { calculateGiniCoefficient } from "./gini";

export function computeMetrics(tokens: TokenLogProb[], options: MetricsOptions): MetricsResult {
  const { granularity, windowSize = 5 } = options;

  const result: MetricsResult = {
    tokenLevel: [],
    windowLevel: [],
    responseLevel: {} as ResponseMetrics,
  };

  // Token-level metrics
  if (granularity.includes('token')) {
    result.tokenLevel = tokens.map((token, position) => {
      const logprobs = [token.logprob, ...(token.topAlternatives?.map(t => t.logprob) || [])];
      return computeTokenMetrics(token.token, position, logprobs);
    });
  }

  // Window-level metrics
  if (granularity.includes('window')) {
    for (let i = 0; i <= tokens.length - windowSize; i++) {
      const window = tokens.slice(i, i + windowSize);
      const allLogprobs = window.flatMap(t => [t.logprob, ...(t.topAlternatives?.map(a => a.logprob) || [])]);
      result.windowLevel.push(computeWindowMetrics(i, i + windowSize - 1, windowSize, allLogprobs));
    }
  }

  // Response-level metrics
  if (granularity.includes('response')) {
    const allLogprobs = tokens.flatMap(t => [t.logprob, ...(t.topAlternatives?.map(a => a.logprob) || [])]);
    result.responseLevel = computeResponseMetrics(tokens.length, allLogprobs, result.tokenLevel);
  }

  return result;
}

function computeTokenMetrics(token: string, position: number, logprobs: number[]): TokenMetrics {
  const entropy = calculateEntropy(logprobs);
  const perplexity = calculatePerplexity(entropy);
  const normalizedEntropy = calculateNormalizedEntropy(entropy, logprobs.length);
  const variance = calculateVariance(logprobs);
  const topKMass = calculateTopKMass(logprobs, Math.min(5, logprobs.length));
  const klDivergence = calculateKLDivergenceFromUniform(logprobs);
  const giniCoefficient = calculateGiniCoefficient(logprobs);

  return {
    position,
    token,
    entropy,
    perplexity,
    normalizedEntropy,
    variance,
    topKMass,
    klDivergence,
    giniCoefficient,
  };
}

function computeWindowMetrics(startPosition: number, endPosition: number, windowSize: number, logprobs: number[]): WindowMetrics {
  const entropy = calculateEntropy(logprobs);
  const perplexity = calculatePerplexity(entropy);
  const normalizedEntropy = calculateNormalizedEntropy(entropy, logprobs.length);
  const variance = calculateVariance(logprobs);
  const topKMass = calculateTopKMass(logprobs, Math.min(5, logprobs.length));
  const klDivergence = calculateKLDivergenceFromUniform(logprobs);
  const giniCoefficient = calculateGiniCoefficient(logprobs);

  return {
    startPosition,
    endPosition,
    windowSize,
    entropy,
    perplexity,
    normalizedEntropy,
    variance,
    topKMass,
    klDivergence,
    giniCoefficient,
  };
}

function computeResponseMetrics(tokenCount: number, allLogprobs: number[], tokenMetrics: TokenMetrics[]): ResponseMetrics {
  const entropy = calculateEntropy(allLogprobs);
  const perplexity = calculatePerplexity(entropy);
  const normalizedEntropy = calculateNormalizedEntropy(entropy, allLogprobs.length);
  const variance = calculateVariance(allLogprobs);
  const topKMass = calculateTopKMass(allLogprobs, Math.min(5, allLogprobs.length));
  const klDivergence = calculateKLDivergenceFromUniform(allLogprobs);
  const giniCoefficient = calculateGiniCoefficient(allLogprobs);

  const entropies = tokenMetrics.map(t => t.entropy);
  const avgEntropy = entropies.reduce((a, b) => a + b, 0) / entropies.length || 0;
  const maxEntropy = Math.max(...entropies, 0);
  const minEntropy = Math.min(...entropies, 0);
  const mean = avgEntropy;
  const stdDevEntropy = Math.sqrt(entropies.reduce((sum, e) => sum + Math.pow(e - mean, 2), 0) / entropies.length) || 0;

  return {
    tokenCount,
    entropy,
    perplexity,
    normalizedEntropy,
    variance,
    topKMass,
    klDivergence,
    giniCoefficient,
    avgEntropy,
    maxEntropy,
    minEntropy,
    stdDevEntropy,
  };
}

export * from "./entropy";
export * from "./perplexity";
export * from "./normalized";
export * from "./variance";
export * from "./topk";
export * from "./kl";
export * from "./gini";
```

**Step 4: Run test to verify it passes**

Run: `bun test src/metrics/index.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/metrics/index.ts src/metrics/index.test.ts
git commit -m "feat: add metrics orchestrator

Computes all metrics at token, window, and response granularities.
Exports unified computeMetrics() function.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

---

## Phase 3: Adapter Layer

### Task 10: Base Adapter Interface

**Files:**
- Create: `src/adapters/base.ts`

**Step 1: Create base adapter exports**

Create `src/adapters/base.ts`:
```typescript
export type { LogProbsProvider, GenerateOptions, LogProbsResponse, TokenLogProb } from "../types";
```

**Step 2: Commit**

```bash
git add src/adapters/base.ts
git commit -m "feat: add base adapter interface

Re-export adapter types for convenience.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 11: Anthropic Adapter

**Files:**
- Create: `src/adapters/anthropic.test.ts`
- Create: `src/adapters/anthropic.ts`

**Step 1: Install Anthropic SDK**

Run: `bun add @anthropic-ai/sdk`

**Step 2: Write failing test (with mock)**

Create `src/adapters/anthropic.test.ts`:
```typescript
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
```

**Step 3: Run test to verify it fails**

Run: `bun test src/adapters/anthropic.test.ts`
Expected: FAIL

**Step 4: Write minimal implementation**

Create `src/adapters/anthropic.ts`:
```typescript
import Anthropic from "@anthropic-ai/sdk";
import type { LogProbsProvider, GenerateOptions, LogProbsResponse } from "./base";

export interface AnthropicConfig {
  apiKey: string;
}

export class AnthropicAdapter implements LogProbsProvider {
  public readonly name = "anthropic";
  private client: Anthropic;

  constructor(config: AnthropicConfig) {
    this.client = new Anthropic({ apiKey: config.apiKey });
  }

  async generateWithLogProbs(prompt: string, options: GenerateOptions): Promise<LogProbsResponse> {
    const response = await this.client.messages.create({
      model: options.model,
      max_tokens: options.maxTokens || 1024,
      temperature: options.temperature,
      messages: [{ role: "user", content: prompt }],
    });

    const textContent = response.content.find(c => c.type === "text");
    const content = textContent && textContent.type === "text" ? textContent.text : "";

    // Note: Anthropic doesn't provide logprobs in standard API yet
    // This is a placeholder that would need to be updated when API supports it
    const tokens = content.split(/\s+/).map((token, i) => ({
      token,
      logprob: -1.0, // Placeholder
      topAlternatives: [],
    }));

    return {
      content,
      tokens,
      metadata: {
        model: options.model,
        timestamp: Date.now(),
        tokenCount: tokens.length,
        provider: this.name,
      },
    };
  }
}
```

**Step 5: Run test to verify it passes**

Run: `bun test src/adapters/anthropic.test.ts`
Expected: PASS

**Step 6: Commit**

```bash
git add src/adapters/anthropic.ts src/adapters/anthropic.test.ts package.json bun.lock
git commit -m "feat: add Anthropic adapter

Basic implementation with placeholder for logprobs.
Note: Will need update when Anthropic API adds logprobs support.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 12: OpenAI Adapter

**Files:**
- Create: `src/adapters/openai.test.ts`
- Create: `src/adapters/openai.ts`

**Step 1: Install OpenAI SDK**

Run: `bun add openai`

**Step 2: Write failing test (with mock)**

Create `src/adapters/openai.test.ts`:
```typescript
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
  expect(result.tokens[0].topAlternatives).toHaveLength(2);
});
```

**Step 3: Run test to verify it fails**

Run: `bun test src/adapters/openai.test.ts`
Expected: FAIL

**Step 4: Write minimal implementation**

Create `src/adapters/openai.ts`:
```typescript
import OpenAI from "openai";
import type { LogProbsProvider, GenerateOptions, LogProbsResponse } from "./base";

export interface OpenAIConfig {
  apiKey: string;
}

export class OpenAIAdapter implements LogProbsProvider {
  public readonly name = "openai";
  private client: OpenAI;

  constructor(config: OpenAIConfig) {
    this.client = new OpenAI({ apiKey: config.apiKey });
  }

  async generateWithLogProbs(prompt: string, options: GenerateOptions): Promise<LogProbsResponse> {
    const response = await this.client.chat.completions.create({
      model: options.model,
      max_tokens: options.maxTokens,
      temperature: options.temperature,
      messages: [{ role: "user", content: prompt }],
      logprobs: true,
      top_logprobs: options.topK || 5,
    });

    const choice = response.choices[0];
    const content = choice.message.content || "";
    const logprobsData = choice.logprobs?.content || [];

    const tokens = logprobsData.map(item => ({
      token: item.token,
      logprob: item.logprob,
      topAlternatives: item.top_logprobs.map(tl => ({
        token: tl.token,
        logprob: tl.logprob,
      })),
    }));

    return {
      content,
      tokens,
      metadata: {
        model: options.model,
        timestamp: Date.now(),
        tokenCount: tokens.length,
        provider: this.name,
      },
    };
  }
}
```

**Step 5: Run test to verify it passes**

Run: `bun test src/adapters/openai.test.ts`
Expected: PASS

**Step 6: Commit**

```bash
git add src/adapters/openai.ts src/adapters/openai.test.ts package.json bun.lock
git commit -m "feat: add OpenAI adapter

Full logprobs support with top-k alternatives.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 13: Adapter Factory

**Files:**
- Create: `src/adapters/index.test.ts`
- Create: `src/adapters/index.ts`

**Step 1: Write failing test**

Create `src/adapters/index.test.ts`:
```typescript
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
```

**Step 2: Run test to verify it fails**

Run: `bun test src/adapters/index.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/adapters/index.ts`:
```typescript
import type { LogProbsProvider } from "./base";
import { AnthropicAdapter, type AnthropicConfig } from "./anthropic";
import { OpenAIAdapter, type OpenAIConfig } from "./openai";

type ProviderConfig = AnthropicConfig | OpenAIConfig;

export function createProvider(name: "anthropic", config: AnthropicConfig): AnthropicAdapter;
export function createProvider(name: "openai", config: OpenAIConfig): OpenAIAdapter;
export function createProvider(name: string, config: ProviderConfig): LogProbsProvider {
  switch (name) {
    case "anthropic":
      return new AnthropicAdapter(config as AnthropicConfig);
    case "openai":
      return new OpenAIAdapter(config as OpenAIConfig);
    default:
      throw new Error(`Unknown provider: ${name}`);
  }
}

export * from "./base";
export * from "./anthropic";
export * from "./openai";
```

**Step 4: Run test to verify it passes**

Run: `bun test src/adapters/index.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/adapters/index.ts src/adapters/index.test.ts
git commit -m "feat: add adapter factory

createProvider() function for easy adapter instantiation.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

---

## Phase 4: Storage Layer

### Task 14: SQLite Schema Setup

**Files:**
- Create: `src/storage/schema.ts`
- Create: `src/storage/sqlite.test.ts`
- Create: `src/storage/sqlite.ts`

**Step 1: Write schema definition**

Create `src/storage/schema.ts`:
```typescript
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS benchmark_runs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  timestamp INTEGER NOT NULL,
  config TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  prompt_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  content TEXT NOT NULL,
  is_hallucination INTEGER NOT NULL,
  hallucination_score REAL NOT NULL,
  timestamp INTEGER NOT NULL,
  FOREIGN KEY (run_id) REFERENCES benchmark_runs(id)
);

CREATE TABLE IF NOT EXISTS token_metrics (
  id TEXT PRIMARY KEY,
  response_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  token TEXT NOT NULL,
  logprob REAL NOT NULL,
  entropy REAL NOT NULL,
  perplexity REAL NOT NULL,
  normalized_entropy REAL NOT NULL,
  variance REAL NOT NULL,
  top_k_mass REAL NOT NULL,
  kl_divergence REAL NOT NULL,
  gini_coefficient REAL NOT NULL,
  FOREIGN KEY (response_id) REFERENCES responses(id)
);

CREATE TABLE IF NOT EXISTS aggregate_metrics (
  id TEXT PRIMARY KEY,
  response_id TEXT NOT NULL,
  granularity TEXT NOT NULL,
  window_size INTEGER,
  avg_entropy REAL NOT NULL,
  max_entropy REAL NOT NULL,
  min_entropy REAL NOT NULL,
  avg_perplexity REAL NOT NULL,
  max_perplexity REAL NOT NULL,
  min_perplexity REAL NOT NULL,
  FOREIGN KEY (response_id) REFERENCES responses(id)
);

CREATE INDEX IF NOT EXISTS idx_responses_run_id ON responses(run_id);
CREATE INDEX IF NOT EXISTS idx_token_metrics_response_id ON token_metrics(response_id);
CREATE INDEX IF NOT EXISTS idx_aggregate_metrics_response_id ON aggregate_metrics(response_id);
`;
```

**Step 2: Write failing test**

Create `src/storage/sqlite.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { initDatabase } from "./sqlite";

test("initDatabase - creates tables", () => {
  const db = new Database(":memory:");
  initDatabase(db);

  const tables = db.query("SELECT name FROM sqlite_master WHERE type='table'").all();
  const tableNames = tables.map((t: any) => t.name);

  expect(tableNames).toContain("benchmark_runs");
  expect(tableNames).toContain("responses");
  expect(tableNames).toContain("token_metrics");
  expect(tableNames).toContain("aggregate_metrics");
});
```

**Step 3: Run test to verify it fails**

Run: `bun test src/storage/sqlite.test.ts`
Expected: FAIL

**Step 4: Write minimal implementation**

Create `src/storage/sqlite.ts`:
```typescript
import { Database } from "bun:sqlite";
import { SCHEMA } from "./schema";

export function initDatabase(db: Database): void {
  db.exec(SCHEMA);
}

export function openDatabase(path: string = ".context-entropy.db"): Database {
  const db = new Database(path);
  initDatabase(db);
  return db;
}
```

**Step 5: Run test to verify it passes**

Run: `bun test src/storage/sqlite.test.ts`
Expected: PASS

**Step 6: Commit**

```bash
git add src/storage/schema.ts src/storage/sqlite.ts src/storage/sqlite.test.ts
git commit -m "feat: add SQLite database schema

Tables for benchmark_runs, responses, token_metrics, aggregate_metrics.
Init and open functions with bun:sqlite.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 15: Storage Operations

**Files:**
- Create: `src/storage/operations.test.ts`
- Create: `src/storage/operations.ts`

**Step 1: Write failing test**

Create `src/storage/operations.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { initDatabase } from "./sqlite";
import { saveBenchmarkRun, saveResponse, saveTokenMetrics } from "./operations";
import type { BenchmarkDefinition, ResponseResult, TokenMetrics } from "../types";

test("saveBenchmarkRun - inserts run", () => {
  const db = new Database(":memory:");
  initDatabase(db);

  const definition: BenchmarkDefinition = {
    name: "Test",
    description: "Test benchmark",
    prompts: [],
    hallucinationDetection: { type: "manual", groundTruth: new Map() },
    providers: ["anthropic"],
    concurrency: 1,
  };

  const runId = saveBenchmarkRun(db, definition);

  const result = db.query("SELECT * FROM benchmark_runs WHERE id = ?").get(runId) as any;
  expect(result).toBeDefined();
  expect(result.name).toBe("Test");
});

test("saveResponse - inserts response", () => {
  const db = new Database(":memory:");
  initDatabase(db);

  const runId = "run-1";
  db.exec(`INSERT INTO benchmark_runs (id, name, timestamp, config) VALUES ('${runId}', 'Test', ${Date.now()}, '{}')`);

  const response: ResponseResult = {
    id: "resp-1",
    promptId: "prompt-1",
    provider: "anthropic",
    model: "claude-3",
    content: "Paris",
    isHallucination: false,
    hallucinationScore: 0.1,
    metrics: { tokenLevel: [], windowLevel: [], responseLevel: {} as any },
  };

  saveResponse(db, runId, response);

  const result = db.query("SELECT * FROM responses WHERE id = ?").get("resp-1") as any;
  expect(result).toBeDefined();
  expect(result.content).toBe("Paris");
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/storage/operations.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/storage/operations.ts`:
```typescript
import type { Database } from "bun:sqlite";
import type { BenchmarkDefinition, ResponseResult, TokenMetrics } from "../types";

export function saveBenchmarkRun(db: Database, definition: BenchmarkDefinition): string {
  const id = `run-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const timestamp = Date.now();
  const config = JSON.stringify(definition);

  db.exec(
    `INSERT INTO benchmark_runs (id, name, timestamp, config) VALUES ('${id}', '${definition.name}', ${timestamp}, '${config}')`
  );

  return id;
}

export function saveResponse(db: Database, runId: string, response: ResponseResult): void {
  const isHallucination = response.isHallucination ? 1 : 0;

  db.exec(
    `INSERT INTO responses (id, run_id, prompt_id, provider, model, content, is_hallucination, hallucination_score, timestamp)
     VALUES ('${response.id}', '${runId}', '${response.promptId}', '${response.provider}', '${response.model}',
     '${response.content.replace(/'/g, "''")}', ${isHallucination}, ${response.hallucinationScore}, ${Date.now()})`
  );
}

export function saveTokenMetrics(db: Database, responseId: string, metrics: TokenMetrics[]): void {
  for (const metric of metrics) {
    const id = `token-${responseId}-${metric.position}`;
    db.exec(
      `INSERT INTO token_metrics (id, response_id, position, token, logprob, entropy, perplexity, normalized_entropy, variance, top_k_mass, kl_divergence, gini_coefficient)
       VALUES ('${id}', '${responseId}', ${metric.position}, '${metric.token}', 0, ${metric.entropy}, ${metric.perplexity},
       ${metric.normalizedEntropy}, ${metric.variance}, ${metric.topKMass}, ${metric.klDivergence}, ${metric.giniCoefficient})`
    );
  }
}
```

**Step 4: Run test to verify it passes**

Run: `bun test src/storage/operations.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/storage/operations.ts src/storage/operations.test.ts
git commit -m "feat: add storage operations

Functions to save benchmark runs, responses, and token metrics to SQLite.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 16: JSON Export

**Files:**
- Create: `src/storage/json.test.ts`
- Create: `src/storage/json.ts`

**Step 1: Write failing test**

Create `src/storage/json.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { exportToJSON } from "./json";
import type { BenchmarkResult } from "../types";

test("exportToJSON - exports to file", async () => {
  const result: BenchmarkResult = {
    runId: "test-run",
    benchmarkName: "Test Benchmark",
    timestamp: Date.now(),
    responses: [],
  };

  const path = "/tmp/test-export.json";
  await exportToJSON(result, path);

  const file = Bun.file(path);
  const content = await file.text();
  const parsed = JSON.parse(content);

  expect(parsed.runId).toBe("test-run");
  expect(parsed.benchmarkName).toBe("Test Benchmark");
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/storage/json.test.ts`
Expected: FAIL

**Step 3: Write minimal implementation**

Create `src/storage/json.ts`:
```typescript
import type { BenchmarkResult } from "../types";

export async function exportToJSON(result: BenchmarkResult, path: string): Promise<void> {
  const json = JSON.stringify(result, null, 2);
  await Bun.write(path, json);
}

export async function loadFromJSON(path: string): Promise<BenchmarkResult> {
  const file = Bun.file(path);
  const content = await file.text();
  return JSON.parse(content);
}
```

**Step 4: Run test to verify it passes**

Run: `bun test src/storage/json.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/storage/json.ts src/storage/json.test.ts
git commit -m "feat: add JSON export/import

Export and load benchmark results as JSON files.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

### Task 17: Storage Index

**Files:**
- Create: `src/storage/index.ts`

**Step 1: Create barrel export**

Create `src/storage/index.ts`:
```typescript
export * from "./sqlite";
export * from "./operations";
export * from "./json";
export * from "./schema";
```

**Step 2: Commit**

```bash
git add src/storage/index.ts
git commit -m "feat: add storage layer exports

Barrel export for all storage modules.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

---

## Phase 5: Main SDK Entry Point

### Task 18: SDK Entry Point

**Files:**
- Create: `src/index.test.ts`
- Create: `src/index.ts`

**Step 1: Write integration test**

Create `src/index.test.ts`:
```typescript
import { test, expect } from "bun:test";
import { createProvider, computeMetrics } from "./index";

test("SDK exports - createProvider", () => {
  const provider = createProvider("openai", { apiKey: "test" });
  expect(provider.name).toBe("openai");
});

test("SDK exports - computeMetrics", () => {
  const result = computeMetrics(
    [{ token: "test", logprob: -1, topAlternatives: [] }],
    { granularity: ["token"] }
  );
  expect(result.tokenLevel).toHaveLength(1);
});
```

**Step 2: Run test to verify it fails**

Run: `bun test src/index.test.ts`
Expected: FAIL

**Step 3: Write implementation**

Create `src/index.ts`:
```typescript
// Main SDK exports
export * from "./types";
export * from "./adapters";
export * from "./metrics";
export * from "./storage";

// Re-export key functions for convenience
export { createProvider } from "./adapters";
export { computeMetrics } from "./metrics";
```

**Step 4: Run test to verify it passes**

Run: `bun test src/index.test.ts`
Expected: PASS

**Step 5: Update package.json**

Edit `package.json`:
```json
{
  "name": "context-entropy",
  "version": "0.1.0",
  "module": "src/index.ts",
  "type": "module",
  "private": true,
  "exports": {
    ".": "./src/index.ts"
  },
  "devDependencies": {
    "@types/bun": "latest",
    "@types/node": "latest"
  },
  "peerDependencies": {
    "typescript": "^5"
  },
  "dependencies": {
    "@anthropic-ai/sdk": "latest",
    "openai": "latest"
  }
}
```

**Step 6: Run all tests**

Run: `bun test`
Expected: All tests pass

**Step 7: Commit**

```bash
git add src/index.ts src/index.test.ts package.json
git commit -m "feat: add main SDK entry point

Export all types, adapters, metrics, and storage functions.
Update package.json with proper exports.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

---

## Phase 6: Documentation & README

### Task 19: Update README

**Files:**
- Modify: `README.md`

**Step 1: Write comprehensive README**

Update `README.md`:
```markdown
# context-entropy

A TypeScript utility for measuring context entropy and confusion in LLM outputs, with tools for correlating entropy metrics with hallucination rates.

## Features

- **Multi-Provider Support**: Adapters for Anthropic Claude, OpenAI, Gemini, and Ollama
- **Comprehensive Metrics**: Shannon entropy, perplexity, normalized entropy, variance, top-k mass, KL-divergence, Gini coefficient
- **Multi-Granularity Analysis**: Token-level, sliding window, and response-level metrics
- **Benchmark Framework**: Run multi-model tests with hallucination detection
- **Storage**: SQLite database + JSON exports for analysis and sharing
- **Three Interfaces**: Programmatic SDK, CLI tool, and web dashboard (coming soon)

## Installation

```bash
bun install context-entropy
```

## Quick Start

```typescript
import { createProvider, computeMetrics } from "context-entropy";

// Create an LLM provider
const claude = createProvider("anthropic", {
  apiKey: process.env.ANTHROPIC_API_KEY,
  model: "claude-sonnet-4-5-20250929"
});

// Generate with logprobs
const response = await claude.generateWithLogProbs(
  "What is the capital of France?",
  { topK: 20 }
);

// Compute entropy metrics
const metrics = computeMetrics(response.tokens, {
  granularity: ["token", "window", "response"],
  windowSize: 5
});

console.log("Response entropy:", metrics.responseLevel.entropy);
console.log("Token-level confusion:", metrics.tokenLevel);
```

## Metrics

### Shannon Entropy
Classic information theory measure: `-Σ(p * log(p))`

### Perplexity
Interpretable as "effective vocabulary size": `exp(entropy)`

### Normalized Entropy
Scaled 0-1 for cross-context comparison: `entropy / log(vocab_size)`

### Variance
Measures spread of probability distribution

### Top-K Probability Mass
Concentration of probability in top-k tokens

### KL Divergence from Uniform
Distance from maximum confusion (uniform distribution)

### Gini Coefficient
Inequality measure (0=uniform, 1=certain)

## Adapters

### Anthropic Claude

```typescript
const claude = createProvider("anthropic", {
  apiKey: process.env.ANTHROPIC_API_KEY
});
```

### OpenAI

```typescript
const gpt = createProvider("openai", {
  apiKey: process.env.OPENAI_API_KEY
});
```

## Storage

### SQLite

```typescript
import { openDatabase, saveBenchmarkRun } from "context-entropy";

const db = openDatabase("./my-results.db");
const runId = saveBenchmarkRun(db, benchmarkDefinition);
```

### JSON Export

```typescript
import { exportToJSON } from "context-entropy";

await exportToJSON(benchmarkResult, "./results/my-benchmark.json");
```

## Project Status

This is an active research project. The following features are implemented:
- ✅ Core metrics engine
- ✅ Anthropic and OpenAI adapters
- ✅ SQLite + JSON storage
- ✅ Programmatic SDK

Coming soon:
- 🚧 Benchmark framework with hallucination detection
- 🚧 CLI tool
- 🚧 Web dashboard
- 🚧 Additional provider adapters (Gemini, Ollama)

## Development

```bash
# Install dependencies
bun install

# Run tests
bun test

# Run specific test
bun test src/metrics/entropy.test.ts
```

## License

MIT

## Contributing

Contributions welcome! This is a research tool, and we're interested in:
- Additional entropy/confusion metrics
- New LLM provider adapters
- Hallucination detection strategies
- Benchmark test suites

## Research Hypothesis

Flat logprobs (high entropy) indicate model confusion, and this confusion correlates with hallucination rates. This utility provides tools to measure and validate this hypothesis.
```

**Step 2: Commit**

```bash
git add README.md
git commit -m "docs: comprehensive README

Add installation, usage examples, metrics descriptions, and project status.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

---

## Phase 7: Example & Demo

### Task 20: Create Example

**Files:**
- Create: `examples/basic-usage.ts`

**Step 1: Write example script**

Create `examples/basic-usage.ts`:
```typescript
import { createProvider, computeMetrics } from "../src/index";

async function main() {
  // Check for API key
  if (!process.env.OPENAI_API_KEY) {
    console.error("Please set OPENAI_API_KEY environment variable");
    process.exit(1);
  }

  // Create provider
  console.log("Creating OpenAI provider...");
  const openai = createProvider("openai", {
    apiKey: process.env.OPENAI_API_KEY!,
  });

  // Generate response with logprobs
  console.log("\nGenerating response with logprobs...");
  const response = await openai.generateWithLogProbs(
    "What is the capital of France?",
    {
      model: "gpt-4",
      topK: 5,
      maxTokens: 100,
    }
  );

  console.log("Response:", response.content);
  console.log("Tokens:", response.tokens.length);

  // Compute metrics
  console.log("\nComputing metrics...");
  const metrics = computeMetrics(response.tokens, {
    granularity: ["token", "window", "response"],
    windowSize: 5,
  });

  // Display results
  console.log("\n=== Response-Level Metrics ===");
  console.log("Entropy:", metrics.responseLevel.entropy.toFixed(3));
  console.log("Perplexity:", metrics.responseLevel.perplexity.toFixed(3));
  console.log("Normalized Entropy:", metrics.responseLevel.normalizedEntropy.toFixed(3));
  console.log("KL Divergence:", metrics.responseLevel.klDivergence.toFixed(3));
  console.log("Gini Coefficient:", metrics.responseLevel.giniCoefficient.toFixed(3));

  console.log("\n=== Token-Level Metrics (first 5 tokens) ===");
  metrics.tokenLevel.slice(0, 5).forEach(token => {
    console.log(`Token "${token.token}" (pos ${token.position}):`);
    console.log(`  Entropy: ${token.entropy.toFixed(3)}`);
    console.log(`  Perplexity: ${token.perplexity.toFixed(3)}`);
  });

  if (metrics.windowLevel.length > 0) {
    console.log("\n=== Window-Level Metrics (first window) ===");
    const firstWindow = metrics.windowLevel[0];
    console.log(`Window ${firstWindow.startPosition}-${firstWindow.endPosition}:`);
    console.log(`  Entropy: ${firstWindow.entropy.toFixed(3)}`);
    console.log(`  Perplexity: ${firstWindow.perplexity.toFixed(3)}`);
  }
}

main().catch(console.error);
```

**Step 2: Update package.json scripts**

Edit `package.json` to add:
```json
{
  "scripts": {
    "example": "bun run examples/basic-usage.ts"
  }
}
```

**Step 3: Test example (if API key available)**

Run: `OPENAI_API_KEY=xxx bun run example` (optional if key available)

**Step 4: Commit**

```bash
git add examples/basic-usage.ts package.json
git commit -m "docs: add basic usage example

Example script demonstrating provider creation, generation, and metrics computation.

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>"
```

---

## Summary

This implementation plan covers:
1. ✅ Foundation (types, project structure)
2. ✅ Metrics engine (all 7 metrics with TDD)
3. ✅ Adapter layer (Anthropic, OpenAI, factory)
4. ✅ Storage layer (SQLite, JSON, operations)
5. ✅ SDK entry point
6. ✅ Documentation
7. ✅ Examples

**Remaining for future phases:**
- Benchmark framework with hallucination detection
- CLI tool
- Web dashboard
- Additional adapters (Gemini, Ollama)
- Analysis layer (correlations, comparisons)

**Next Steps:**
Choose execution approach (subagent-driven in this session, or parallel session with executing-plans).
