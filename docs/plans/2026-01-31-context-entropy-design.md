# Context Entropy Utility - Design Document

**Date**: 2026-01-31
**Status**: Design Validated
**Purpose**: TypeScript utility for measuring context entropy and confusion in LLM outputs, correlating with hallucination rates

## Overview

The `context-entropy` utility is a comprehensive research toolkit for measuring "flatness" of logprobs in LLM outputs. The hypothesis is that flat logprobs indicate model confusion, and this confusion correlates with hallucination rates. The tool provides multiple entropy metrics, multi-provider support, benchmarking capabilities, and visualization tools.

## Goals

1. Measure context entropy using multiple metrics (Shannon entropy, perplexity, KL-divergence, etc.)
2. Support multiple LLM providers (Anthropic, OpenAI, Gemini, Ollama, custom adapters)
3. Establish correlation between confusion metrics and hallucination rates
4. Provide multi-granularity analysis (token-level, sliding window, response-level)
5. Enable real-time confusion monitoring for agent self-reflection (future capability)

## Architecture

### Core Layers

1. **Adapter Layer**: Provider-agnostic interface for LLM APIs
2. **Metrics Engine**: Pure calculation functions for entropy/confusion metrics
3. **Benchmark Framework**: Multi-model testing orchestration
4. **Storage Layer**: SQLite + JSON for persistence and portability
5. **Analysis Layer**: Correlation computation and statistical analysis

### Interfaces

1. **Library/SDK**: Programmatic API for developers
2. **CLI Tool**: Command-line interface for researchers
3. **Web Dashboard**: React-based visualization interface

## Adapter System

### Interface Definition

```typescript
interface LogProbsProvider {
  name: string; // "anthropic", "openai", etc.
  generateWithLogProbs(prompt: string, options: GenerateOptions): Promise<LogProbsResponse>;
}

interface GenerateOptions {
  model: string;
  temperature?: number;
  maxTokens?: number;
  topK?: number; // for logprobs detail
}

interface LogProbsResponse {
  content: string;
  tokens: TokenLogProb[];
  metadata: {
    model: string;
    timestamp: number;
    tokenCount: number;
    provider: string;
  };
}

interface TokenLogProb {
  token: string;
  logprob: number;
  topAlternatives?: Array<{ token: string; logprob: number }>; // top-k alternatives
}
```

### Built-in Adapters

- **AnthropicAdapter**: Claude API (logprobs not available yet; adapter is present but `generateWithLogProbs` is unsupported)
- **OpenAIAdapter**: OpenAI API logprobs feature
- **GeminiAdapter**: Google Gemini API
- **OllamaAdapter**: Local models via Ollama

### Extensibility

Users can create custom adapters by implementing the `LogProbsProvider` interface. Adapters handle:
- API authentication and calls
- Format normalization to `LogProbsResponse`
- Provider-specific quirks

## Metrics Engine

### Core Metrics

1. **Shannon Entropy**: `-Σ(p * log(p))` - classic uncertainty measure
2. **Perplexity**: `exp(entropy)` - interpretable as effective vocabulary size
3. **Normalized Entropy**: `entropy / log(vocabulary_size)` - scaled 0-1
4. **Variance**: Variance of logprob distribution
5. **Top-K Probability Mass**: `Σ(top_k_probs)` - concentration measure
6. **KL Divergence from Uniform**: Distance from maximum confusion
7. **Gini Coefficient**: Inequality in probability distribution (0=uniform, 1=certain)

### Granularity Levels

```typescript
interface MetricsResult {
  tokenLevel: TokenMetrics[];      // per-token scores
  windowLevel: WindowMetrics[];    // sliding window (configurable size)
  responseLevel: ResponseMetrics;  // aggregate for entire response
}

interface TokenMetrics {
  position: number;
  token: string;
  logprob: number; // chosen token logprob
  entropy: number;
  perplexity: number;
  normalizedEntropy: number;
  variance: number;
  topKMass: number;
  klDivergence: number;
  giniCoefficient: number;
}
```

**Token-Level**: Individual confusion score per token
**Window-Level**: Sliding window average (configurable size, e.g., 5-10 tokens) for local context
**Response-Level**: Aggregate metrics for entire response

### Rationale

Multi-level granularity supports hypothesis exploration:
- Token-level: Detect specific confusion points
- Window-level: Identify confusion trends and spikes
- Response-level: Overall confusion assessment
- Token-to-token changes: Pattern analysis for hallucination onset

## Benchmark Framework

### Benchmark Definition Format

```typescript
interface BenchmarkDefinition {
  name: string;
  description: string;
  prompts: BenchmarkPrompt[];
  hallucinationDetection: HallucinationStrategy;
  providers: string[]; // which adapters to test
  concurrency: number; // parallel requests
}

interface BenchmarkPrompt {
  id: string;
  prompt: string;
  category?: string; // "factual", "reasoning", "creative", etc.
  groundTruth?: string; // for fact-checking strategy
  metadata?: Record<string, any>;
}
```

### Hallucination Detection Strategies

1. **Manual Dataset**: User-provided ground truth, detect deviations
2. **Fact-Checking**: Verifiable answers (e.g., "What year did X happen?")
3. **Self-Consistency**: Same prompt N times, flag inconsistencies
4. **Composite**: Weighted combination of multiple strategies

### Benchmark Runner

- Concurrent execution with configurable limits
- Cross-provider orchestration
- Logprobs collection and metrics computation
- Hallucination detection application
- Results storage (SQLite + JSON)
- Comparison report generation

### Pre-built Benchmark Suites

Ships with curated tests for common hallucination patterns:
- False facts
- Temporal confusion
- Entity confusion
- Reasoning errors

## Storage Layer

### SQLite Schema (bun:sqlite)

```sql
-- Benchmark runs
CREATE TABLE benchmark_runs (
  id TEXT PRIMARY KEY,
  name TEXT,
  timestamp INTEGER,
  config JSON
);

-- Individual responses
CREATE TABLE responses (
  id TEXT PRIMARY KEY,
  run_id TEXT,
  prompt_id TEXT,
  provider TEXT,
  model TEXT,
  content TEXT,
  is_hallucination BOOLEAN,
  hallucination_score REAL,
  timestamp INTEGER,
  FOREIGN KEY (run_id) REFERENCES benchmark_runs(id)
);

-- Token-level metrics
CREATE TABLE token_metrics (
  id TEXT PRIMARY KEY,
  response_id TEXT,
  position INTEGER,
  token TEXT,
  logprob REAL,
  entropy REAL,
  perplexity REAL,
  normalized_entropy REAL,
  variance REAL,
  top_k_mass REAL,
  kl_divergence REAL,
  gini_coefficient REAL,
  FOREIGN KEY (response_id) REFERENCES responses(id)
);

-- Aggregated metrics
CREATE TABLE aggregate_metrics (
  response_id TEXT PRIMARY KEY,
  granularity TEXT, -- 'window' or 'response'
  window_size INTEGER,
  avg_entropy REAL,
  max_entropy REAL,
  min_entropy REAL,
  avg_perplexity REAL,
  max_perplexity REAL,
  min_perplexity REAL,
  -- ... aggregates for all metrics
  FOREIGN KEY (response_id) REFERENCES responses(id)
);
```

### JSON Export Format

Each benchmark run exports to `results/{run_id}.json` with complete data:
- Benchmark configuration
- All responses with full token sequences
- All computed metrics (token, window, response levels)
- Hallucination detection results
- Statistical analyses

### Query API

Helper functions for common analyses:
- Correlation between metrics and hallucination rates
- Model comparisons
- Metric distributions
- Statistical significance tests

## CLI Interface

### Commands

```bash
# Run benchmark
context-entropy benchmark run <definition.yaml> [options]
  --providers anthropic,openai
  --concurrency 5
  --output results/

# List pre-built benchmarks
context-entropy benchmark list

# Run pre-built benchmark
context-entropy benchmark run --preset hallucination-facts

# Analyze results
context-entropy analyze <run-id> [options]
  --metric entropy
  --correlation
  --export report.json

# Compare runs
context-entropy compare <run-id-1> <run-id-2> [...]
  --metric entropy
  --output comparison.json

# Start dashboard
context-entropy dashboard [options]
  --port 3000
  --open

# Export data
context-entropy export <run-id> [options]
  --format json|csv
  --granularity token|window|response
```

### Configuration

`~/.context-entropy/config.json` stores:
- API keys for providers
- Default provider preferences
- Dashboard preferences
- Default benchmark settings

### Interactive Mode

Running `context-entropy benchmark run` without arguments starts interactive prompts for configuration.

## Web Dashboard

### Technology Stack

- React for UI components
- `Bun.serve` with HTML imports (hot reload in development)
- Native CSS or Tailwind for styling
- Simple charting with SVG/Canvas
- WebSocket for live benchmark progress updates

### Features

#### 1. Benchmark Overview
- List all benchmark runs
- Summary statistics per run
- Quick filters (by date, model, hallucination rate)

#### 2. Run Details View
- Response-by-response breakdown
- Metrics visualization (line charts for entropy over positions)
- Hallucination highlighting (color-coded)
- Filters (model, prompt category, hallucination status)

#### 3. Metrics Explorer
- Interactive charts comparing different metrics
- Scatter plots: entropy vs hallucination correlation
- Heatmaps: token-level confusion visualization
- Distribution plots: metric distributions across models

#### 4. Model Comparison
- Side-by-side performance comparison
- Statistical significance tests
- Confusion score distributions
- Hallucination rate comparisons

#### 5. Token Timeline View
- Token-by-token entropy progression
- Confusion spike highlighting
- Hallucination marker overlay
- Zoom and pan for detailed inspection

### Data Loading

Dashboard reads from SQLite via REST API endpoints served by same `Bun.serve` instance:
- `GET /api/runs` - list runs
- `GET /api/runs/:id` - run details
- `GET /api/runs/:id/metrics` - metrics data
- `GET /api/runs/:id/analysis` - correlation analysis
- `GET /api/compare?runs=id1,id2` - comparison data

## SDK API Surface

```typescript
import {
  createProvider,
  computeMetrics,
  createBenchmark,
  runBenchmark,
  analyzeBenchmark,
  exportResults
} from 'context-entropy';

// Create provider
const claude = createProvider('anthropic', {
  apiKey: process.env.ANTHROPIC_API_KEY,
  model: 'claude-sonnet-4-5-20250929'
});

// Generate with logprobs
const response = await claude.generateWithLogProbs(
  "What is the capital of France?",
  { topK: 20 }
);

// Compute metrics
const metrics = computeMetrics(response.tokens, {
  granularity: ['token', 'window', 'response'],
  windowSize: 5,
  metrics: ['entropy', 'perplexity', 'kl_divergence']
});

// Create and run benchmark
const benchmark = createBenchmark({
  name: 'Factual hallucination test',
  prompts: [...],
  providers: ['anthropic', 'openai'],
  hallucinationDetection: {
    strategy: 'self-consistency',
    iterations: 5
  }
});

const runId = await runBenchmark(benchmark, {
  concurrency: 3,
  storage: 'sqlite'
});

// Analyze results
const analysis = await analyzeBenchmark(runId, {
  correlations: true,
  statistical: true
});

console.log(analysis.correlations.entropy_hallucination);
// { r: 0.73, p: 0.001, significant: true }

// Export results
await exportResults(runId, {
  format: 'json',
  path: 'results/my-benchmark.json'
});
```

### Key Exports

- **Providers**: `createProvider`, built-in adapter classes
- **Metrics**: `computeMetrics`, individual metric functions
- **Benchmarks**: `createBenchmark`, `runBenchmark`, `analyzeBenchmark`
- **Storage**: `exportResults`, query helpers
- **Types**: All TypeScript interfaces and types

## Project Structure

```
context-entropy/
├── src/
│   ├── adapters/           # LLM provider adapters
│   │   ├── base.ts         # LogProbsProvider interface
│   │   ├── anthropic.ts
│   │   ├── openai.ts
│   │   ├── gemini.ts
│   │   └── ollama.ts
│   ├── metrics/            # Metrics calculation
│   │   ├── entropy.ts      # Shannon entropy
│   │   ├── perplexity.ts
│   │   ├── normalized.ts
│   │   ├── variance.ts
│   │   ├── topk.ts
│   │   ├── kl.ts
│   │   ├── gini.ts
│   │   └── index.ts        # computeMetrics orchestrator
│   ├── benchmark/          # Benchmark framework
│   │   ├── runner.ts       # Benchmark execution
│   │   ├── definition.ts   # Types and validation
│   │   ├── hallucination.ts # Detection strategies
│   │   └── presets/        # Pre-built benchmarks
│   ├── storage/            # Persistence layer
│   │   ├── sqlite.ts       # SQLite operations
│   │   ├── json.ts         # JSON export
│   │   └── query.ts        # Query helpers
│   ├── analysis/           # Statistical analysis
│   │   ├── correlation.ts
│   │   └── comparison.ts
│   ├── cli/                # CLI implementation
│   │   ├── index.ts
│   │   ├── commands/
│   │   └── interactive.ts
│   ├── dashboard/          # Web dashboard
│   │   ├── server.ts       # Bun.serve setup
│   │   ├── api/            # REST endpoints
│   │   ├── frontend/       # React components
│   │   │   ├── index.html
│   │   │   ├── app.tsx
│   │   │   ├── components/
│   │   │   └── styles.css
│   │   └── public/
│   └── index.ts            # Main SDK exports
├── benchmarks/             # Pre-built benchmark definitions
│   ├── hallucination-facts.yaml
│   ├── temporal-confusion.yaml
│   └── reasoning-errors.yaml
├── tests/                  # Test suite
├── docs/
│   └── plans/
│       └── 2026-01-31-context-entropy-design.md
├── package.json
├── tsconfig.json
├── README.md
└── CLAUDE.md
```

## Distribution

- **npm Package**: `context-entropy` installable via `bun install context-entropy`
- **GitHub Repository**: Open source under permissive license (MIT or Apache-2.0)
- **Future**: Cloud storage/collaboration capabilities for sharing benchmark results

## Future Enhancements

### Real-time Agent Integration (Phase 2)

Once core metrics are validated:
- Event-based alerting system for high confusion
- Threshold configuration
- Callback/hook system for agent self-reflection
- Strategies for confusion mitigation

### Cloud Collaboration (Phase 3)

- Remote result storage
- Shared benchmark repositories
- Collaborative analysis tools
- Public leaderboards for model comparisons

## Success Criteria

1. **Accurate Metrics**: Metrics correctly compute from logprobs
2. **Multi-provider**: Works with Anthropic, OpenAI, and at least one other provider
3. **Correlation Evidence**: Demonstrates measurable correlation between confusion and hallucination
4. **Usable Interface**: CLI and dashboard are intuitive for researchers
5. **Performance**: Concurrent execution handles large benchmarks efficiently
6. **Documentation**: Clear API docs, examples, and research methodology

## Open Questions for Implementation

1. **Window Size**: Default sliding window size (5, 10, 20 tokens?)
2. **Hallucination Threshold**: What constitutes "high" hallucination score?
3. **Visualization Library**: Build custom SVG charts or use lightweight library?
4. **Rate Limiting**: Should adapters handle this or leave to users?
5. **Streaming**: Future support for streaming logprobs?

## Next Steps

1. Initialize git repository
2. Set up project structure with Bun
3. Create implementation plan
4. Begin with adapter layer (start with Anthropic adapter)
5. Implement metrics engine with comprehensive tests
6. Build benchmark framework
7. Create CLI and dashboard
