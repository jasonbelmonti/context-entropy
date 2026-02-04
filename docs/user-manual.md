# Context Entropy User Manual

This manual explains how to use the `context-entropy` SDK in production, how the metrics are computed, and how to run end-to-end examples.

## Requirements

- Runtime: Bun is required for storage (`bun:sqlite`) and JSON export (`Bun.write`).
- API keys: set `OPENAI_API_KEY` for OpenAI examples.

If you only use `computeMetrics` on precomputed logprobs, Node.js is sufficient.

## Getting Started (Logprobs Models)

1. Choose a model that supports logprobs. If the provider does not return logprobs, `generateWithLogProbs` throws.
2. Keep `temperature` low for reproducible diagnostics.
3. Set `topK` between 5 and 20 to balance coverage and cost. Chat models cap `topK` at 5, while the Responses API allows up to 20.
4. If you only have top‑k logprobs, remember that entropy, KL, variance, and Gini reflect the truncated distribution.

## Quick Start

```ts
import { createProvider, computeMetrics } from "context-entropy";

const openai = createProvider("openai", {
  apiKey: process.env.OPENAI_API_KEY!,
});

const response = await openai.generateWithLogProbs(
  "What is the capital of France?",
  { model: "gpt-4", topK: 20 },
);

const metrics = computeMetrics(response.tokens, {
  granularity: ["token", "window", "response"],
  windowSize: 5,
});

console.log(metrics.responseLevel);
```

## Provider Support

### OpenAI

`generateWithLogProbs` uses `chat.completions` for chat-capable models and automatically switches to the Responses API for GPT‑5 and o‑series models (you can override with `useResponses`). Not all models expose logprobs, so ensure the model you choose supports it or the call will throw.

### Anthropic

Anthropic does not expose logprobs via the public API. The Anthropic adapter is included for parity, but `generateWithLogProbs` throws an error.

## Token Logprob Format

`computeMetrics` expects a list of tokens with log probabilities:

```ts
type TokenLogProb = {
  token: string;
  logprob: number;
  topAlternatives?: Array<{ token: string; logprob: number }>;
};
```

The chosen token should be included as `logprob`, and alternative candidates as `topAlternatives`.

## Metric Semantics

- Entropy, KL divergence, variance, and Gini are computed on a normalized distribution of the available logprobs (typically top‑k).
- Top‑k mass is the **raw** probability mass in the returned candidates and indicates how much of the total distribution is covered.
- Window and response metrics are computed by aggregating token‑level metrics, not by pooling token distributions.

When only top‑k logprobs are available, these metrics describe the truncated distribution.

## Interpreting the Scores

Use these metrics together rather than in isolation. The most reliable signals come from **trends** (spikes, plateaus, shifts) across tokens.

**Entropy**  
Higher entropy means the model is less confident about the next token. Sudden spikes often align with ambiguity, tool failures, or hallucination onset.

**Perplexity**  
`exp(entropy)` maps uncertainty to an “effective choice count.” It grows quickly, so compare changes within the same run rather than across different top‑k settings.

**Normalized Entropy**  
Useful for cross‑context comparison, but only meaningful when top‑k is consistent. A normalized value near 1.0 indicates a near‑uniform distribution over the returned candidates.

**Variance**  
Higher variance indicates a more peaked distribution (one token dominates). Low variance indicates many similarly likely alternatives.

**Top‑K Mass**  
Measures how much probability mass is captured by the returned candidates. Low top‑k mass means your metrics are based on a truncated tail and should be interpreted cautiously.

**KL Divergence from Uniform**  
High KL means strong deviation from uniform (confident). Low KL means the distribution is close to uniform (confused).

**Gini Coefficient**  
High Gini means probability is concentrated in a few tokens (confident). Low Gini means a more even distribution (uncertain).

## Practical Patterns

**Confident / factual tokens**  
Low entropy + high KL/Gini + high top‑k mass.

**Uncertain / open‑ended tokens**  
High entropy + low KL/Gini + lower top‑k mass.

**Misleading confidence**  
Low entropy with low top‑k mass can indicate the model is very confident among a small candidate set but still missing a large probability tail.

**Hallucination risk zones**  
Look for sustained entropy spikes or rising entropy while top‑k mass drops.

## API Guide

### `createProvider`

```ts
const openai = createProvider("openai", {
  apiKey: process.env.OPENAI_API_KEY!,
});
```

### `generateWithLogProbs`

```ts
const response = await openai.generateWithLogProbs(prompt, {
  model: "gpt-4",
  maxTokens: 128,
  temperature: 0.2,
  topK: 20,
});
```

For GPT‑5 / o‑series models, either rely on auto‑detection or force the Responses API:

```ts
const response = await openai.generateWithLogProbs(prompt, {
  model: "gpt-5.2",
  useResponses: true,
  maxTokens: 128,
  temperature: 0.2,
  topK: 20,
});
```

### `computeMetrics`

```ts
const metrics = computeMetrics(tokens, {
  granularity: ["token", "window", "response"],
  windowSize: 5,
  metrics: ["entropy", "perplexity", "topk"],
});
```

If `metrics` is provided, unselected metrics are returned as `NaN`.

## Storage

```ts
import {
  openDatabase,
  saveBenchmarkRun,
  saveResponse,
  saveTokenMetrics,
  saveAggregateMetrics,
} from "context-entropy";
```

Benchmark definitions must be JSON‑serializable. `Map` values are stored as:

```json
{ "__type": "Map", "entries": [["key", "value"]] }
```

Function-based strategies are not serializable and will throw.

## JSON Export

```ts
import { exportToJSON } from "context-entropy";

await exportToJSON(benchmarkResult, "./context-entropy.json");
```

## Plotting Metrics Over a Response

Generate a standalone HTML plot from `context-entropy.json`:

```bash
bun run examples/plot-json.ts context-entropy.json --out context-entropy.plot.html
```

Open the generated HTML file in a browser to explore token-level metrics over time.
The heatmap colors tokens by entropy (cool = low, warm = high) to surface uncertainty spikes.

If your heatmap appears truncated, increase `CONTEXT_ENTROPY_MAX_TOKENS` when generating JSON.

In the HTML plot, you can switch the heatmap metric (entropy, perplexity, Gini, etc.) from the dropdown above the heatmap.

## Benchmarking & Evaluation

Use the benchmark runner to:
1. Run N generations per prompt.
2. Aggregate metrics across runs.
3. Correlate those metrics with evaluation scores.

Example:

```bash
bun run examples/benchmark-eval.ts
bun run examples/plot-benchmark.ts benchmark-results.json --out benchmark-results.plot.html
```

The benchmark JSON includes:
- `responses[]` with per-run metrics and `evalScore`
- `aggregates` with per‑prompt averages and correlations

Note: eval scores are stored in the JSON export. The SQLite schema does not currently persist evaluation scores.

### Model comparability caveats

- OpenAI's `top_logprobs` is capped at 5 for chat models, while the Responses API allows up to 20. The adapter clamps `topK` and records `topKRequested` vs `topKUsed` in `generationMetadata`.
- For fair comparisons, align `topK` across models to the lowest supported limit and filter out runs with mismatched `topKUsed`.
- If you see intermittent `server_error` responses, the adapter retries automatically with backoff. Persistent 500s usually indicate a model/parameter mismatch (e.g., unsupported logprobs).

Benchmark definition fields that matter for evaluation:

```ts
const definition: BenchmarkDefinition = {
  name: "My Benchmark",
  description: "Compare prompt variants and models",
  prompts: [
    { id: "baseline", prompt: "Q: ...", variant: "baseline" },
    { id: "contextual", prompt: "Context... Q: ...", variant: "contextual" },
  ],
  providers: ["openai"],
  models: [{ provider: "openai", model: "gpt-4", name: "gpt-4" }],
  runsPerPrompt: 5,
  concurrency: 2,
  hallucinationDetection: { type: "manual", groundTruth: new Map() },
};
```

If you need a custom evaluator, pass it into `runBenchmark`:

```ts
const result = await runBenchmark(definition, {
  providerConfigs: { openai: { apiKey: process.env.OPENAI_API_KEY! } },
  evaluator: async ({ response, promptId }) => {
    const isCorrect = response.includes("Paris");
    return { score: isCorrect ? 1 : 0, label: isCorrect ? "correct" : "incorrect" };
  },
  evaluatorId: "contains-ground-truth",
});
```

Generate an SVG for embedding in docs:

```bash
bun run examples/plot-json.ts docs/plot-fixtures/low-entropy.json --format svg --out docs/assets/plot-low-entropy.svg
```

The repository includes synthetic fixtures in `docs/plot-fixtures/` for reproducible plots.

If your JSON export does not include the prompt text, you can provide it manually:

```bash
bun run examples/plot-json.ts context-entropy.json --prompt-file prompt.txt --out context-entropy.plot.html
```

If you generate JSON with `examples/openai-end-to-end.ts`, the prompt is included automatically.

## End-to-End Examples

- `examples/basic-usage.ts`: minimal OpenAI usage
- `examples/openai-end-to-end.ts`: OpenAI -> metrics -> SQLite -> JSON
- `examples/offline-metrics.ts`: no API calls; compute metrics from synthetic logprobs
- `examples/plot-json.ts`: generate an HTML chart from `context-entropy.json`

Run examples with:

```bash
bun run examples/basic-usage.ts
bun run examples/openai-end-to-end.ts
bun run examples/offline-metrics.ts
bun run examples/plot-json.ts context-entropy.json --out context-entropy.plot.html
```

To increase the response length for plotting:

```bash
CONTEXT_ENTROPY_MAX_TOKENS=512 bun run examples/openai-end-to-end.ts
```

## Troubleshooting

- **Missing logprobs**: OpenAI models that don’t support logprobs will fail. Use a model that supports logprobs or switch to offline analysis.
- **All NaN metrics**: You likely passed `metrics` and excluded the metric you’re inspecting.
- **Zero tokens**: `generateWithLogProbs` returned no tokens; check the response or prompt.
