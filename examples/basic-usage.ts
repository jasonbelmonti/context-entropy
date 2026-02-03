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
      // Ensure the selected model supports logprobs.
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

main().catch((error) => {
  console.error("Failed:", error);
  process.exit(1);
});
