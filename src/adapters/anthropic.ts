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
    throw new Error(
      "Anthropic does not expose logprobs via the public API. generateWithLogProbs is not supported for this provider."
    );
  }
}
