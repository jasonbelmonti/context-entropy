# context-entropy

A TypeScript utility for measuring context entropy and confusion in LLM outputs, with tools for correlating entropy metrics with hallucination rates.

## Features

- **Multi-Provider Support**: Adapters for Anthropic Claude and OpenAI
- **Comprehensive Metrics**: Shannon entropy, perplexity, normalized entropy, variance, top-k mass, KL-divergence, Gini coefficient
- **Multi-Granularity Analysis**: Token-level, sliding window, and response-level metrics
- **Storage**: SQLite database + JSON exports for analysis and sharing
- **Programmatic SDK**: Full TypeScript support with comprehensive type definitions

## Installation

```bash
bun install context-entropy
```

## Quick Start

```typescript
import { createProvider, computeMetrics } from "context-entropy";

// Create an LLM provider
const openai = createProvider("openai", {
  apiKey: process.env.OPENAI_API_KEY
});

// Generate with logprobs
const response = await openai.generateWithLogProbs(
  "What is the capital of France?",
  { model: "gpt-4", topK: 20 }
);

// Compute entropy metrics
const metrics = computeMetrics(response.tokens, {
  granularity: ["token", "window", "response"],
  windowSize: 5
});

console.log("Response entropy:", metrics.responseLevel.entropy);
console.log("Token-level confusion:", metrics.tokenLevel);
```

## User Manual

See `docs/user-manual.md` for a full guide, storage details, and troubleshooting.

## Examples

End-to-end examples are in `examples/`:
- `examples/basic-usage.ts`
- `examples/openai-end-to-end.ts`
- `examples/offline-metrics.ts`
- `examples/plot-json.ts`
- `examples/benchmark-eval.ts`
- `examples/plot-benchmark.ts`

## Plot Examples

These plots were generated with `examples/plot-json.ts` using synthetic fixtures. Each plot includes the analyzed prompt and a token entropy heatmap.

Low-entropy (confident / factual-style) response:
![Low entropy plot](docs/assets/plot-low-entropy.svg)

High-entropy (uncertain / open-ended) response:
![High entropy plot](docs/assets/plot-high-entropy.svg)

The key differences are higher entropy/perplexity with lower KL/Gini and lower top‑k mass in the uncertain case. The heatmap highlights higher‑entropy tokens in warmer colors.

## Metrics

Window- and response-level metrics are computed by aggregating token-level metrics over the selected span (not by pooling token distributions together).

### Shannon Entropy
Classic information theory measure: `-Σ(p * log(p))`

Indicates how much uncertainty or confusion the model has when generating each token. Higher entropy means the model is less confident.

### Perplexity
Interpretable as "effective vocabulary size": `exp(entropy)`

Represents how "perplexed" or uncertain the model is. A perplexity of 50 means the model is choosing from an effective vocabulary of 50 tokens with equal probability.

### Normalized Entropy
Scaled 0-1 for cross-context comparison: `entropy / log(vocab_size)`

Allows comparison of entropy across different token vocabularies by normalizing to a 0-1 scale.

### Variance
Measures spread of probability distribution

Captures how unevenly probabilities are distributed across alternatives. High variance indicates highly peaked distributions.

### Top-K Probability Mass
Concentration of probability in top-k tokens

Shows what fraction of total probability is concentrated in the top-k highest probability tokens. Higher values indicate more confident, less confused predictions.

Note: Entropy, variance, KL divergence, and Gini are computed on a normalized distribution of the available logprobs (typically top-k). When only top-k logprobs are available, these metrics describe the truncated distribution, while top-k mass reflects the raw probability coverage.

If you pass `metrics` in `computeMetrics`, unselected metrics are returned as `NaN` to make missing computations explicit.

## Interpreting Scores

For a deeper guide with interpretation patterns and caveats, see `docs/user-manual.md`.

## Benchmarking & Evaluation

You can run N generations per prompt, compute aggregate metrics, and correlate them with eval scores:

```bash
bun run examples/benchmark-eval.ts
bun run examples/plot-benchmark.ts benchmark-results.json --out benchmark-results.plot.html
```

Note: some models cap `top_logprobs` (OpenAI caps at 5). Use a consistent `topK` across models for fair comparisons.

### KL Divergence from Uniform
Distance from maximum confusion (uniform distribution)

Measures how different the model's distribution is from complete uncertainty (uniform distribution). Higher values indicate more confident predictions.

### Gini Coefficient
Inequality measure (0=uniform, 1=certain)

A statistical measure of inequality. Ranges from 0 (perfectly uniform probabilities) to 1 (all probability on single token).

## Adapters

### Anthropic Claude

```typescript
const claude = createProvider("anthropic", {
  apiKey: process.env.ANTHROPIC_API_KEY
});

// Note: Anthropic does not provide logprobs via the public API yet.
// generateWithLogProbs will throw until logprobs are supported.
```

### OpenAI

```typescript
const gpt = createProvider("openai", {
  apiKey: process.env.OPENAI_API_KEY
});

const response = await gpt.generateWithLogProbs(prompt, { model: "gpt-4", topK: 20 });
```

## Storage

### SQLite

```typescript
import { openDatabase, saveBenchmarkRun, saveAggregateMetrics } from "context-entropy";

const db = openDatabase("./my-results.db");
const runId = saveBenchmarkRun(db, benchmarkDefinition);

// Optionally persist aggregate (response/window) metrics
saveAggregateMetrics(db, responseId, metrics);
```

Note: benchmark definitions must be JSON-serializable. `Map` values are stored as `{ "__type": "Map", "entries": [...] }`. Function-based strategies are not serializable and will throw on save.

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
