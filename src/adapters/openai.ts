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
