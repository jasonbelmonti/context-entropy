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
