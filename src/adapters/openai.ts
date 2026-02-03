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
    const logprobsData = choice.logprobs?.content;

    if (!logprobsData) {
      throw new Error("OpenAI did not return logprobs. Ensure the model supports logprobs and logprobs are enabled.");
    }

    const tokens = logprobsData.map(item => {
      const topLogprobs = item.top_logprobs ?? [];
      const seen = new Set<string>([item.token]);
      const topAlternatives: Array<{ token: string; logprob: number }> = [];

      for (const tl of topLogprobs) {
        if (seen.has(tl.token)) continue;
        seen.add(tl.token);
        topAlternatives.push({ token: tl.token, logprob: tl.logprob });
      }

      const logprob = typeof item.logprob === "number" ? item.logprob : Number.NEGATIVE_INFINITY;

      return {
        token: item.token,
        logprob,
        topAlternatives,
      };
    });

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
