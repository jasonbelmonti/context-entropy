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
    const topKRequested = options.topK ?? 5;
    const topKUsed = clampTopK(topKRequested);
    const request = this.buildRequest(prompt, options, topKUsed);

    try {
      const response = await this.createWithRetry(request);
      return this.parseResponse(response, options.model, topKRequested, topKUsed, options.maxTokens);
    } catch (error: any) {
      if (this.shouldRetryWithMaxCompletionTokens(error, request, options)) {
        const retryRequest = { ...request };
        delete (retryRequest as any).max_tokens;
        (retryRequest as any).max_completion_tokens = options.maxTokens;
        const response = await this.createWithRetry(retryRequest);
        return this.parseResponse(response, options.model, topKRequested, topKUsed, options.maxTokens);
      }
      throw error;
    }
  }

  private buildRequest(prompt: string, options: GenerateOptions, topKUsed: number) {
    const request: Record<string, any> = {
      model: options.model,
      temperature: options.temperature,
      messages: [{ role: "user", content: prompt }],
      logprobs: true,
      top_logprobs: topKUsed,
    };

    if (typeof options.maxTokens === "number") {
      if (this.useMaxCompletionTokens(options.model)) {
        request.max_completion_tokens = options.maxTokens;
      } else {
        request.max_tokens = options.maxTokens;
      }
    }

    return request;
  }

  private useMaxCompletionTokens(model: string): boolean {
    return /^gpt-5/i.test(model);
  }

  private shouldRetryWithMaxCompletionTokens(
    error: any,
    request: Record<string, any>,
    options: GenerateOptions
  ): boolean {
    if (request.max_completion_tokens || typeof options.maxTokens !== "number") {
      return false;
    }
    const message = typeof error?.message === "string" ? error.message : "";
    const param = error?.param ?? error?.error?.param;
    return (
      param === "max_tokens" ||
      message.includes("max_completion_tokens") ||
      message.includes("max_tokens") && message.includes("unsupported")
    );
  }

  private parseResponse(
    response: any,
    model: string,
    topKRequested?: number,
    topKUsed?: number,
    maxTokensRequested?: number
  ): LogProbsResponse {
    const choice = response.choices[0];
    const content = choice.message.content || "";
    const logprobsData = choice.logprobs?.content;

    if (!logprobsData) {
      throw new Error("OpenAI did not return logprobs. Ensure the model supports logprobs and logprobs are enabled.");
    }

    const tokens = logprobsData.map((item: any) => {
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
        model,
        timestamp: Date.now(),
        tokenCount: tokens.length,
        provider: this.name,
        topKRequested,
        topKUsed,
        maxTokensRequested,
      },
    };
  }

  private async createWithRetry(request: Record<string, any>) {
    const maxAttempts = 3;
    let attempt = 0;
    let lastError: any;

    while (attempt < maxAttempts) {
      try {
        return await this.client.chat.completions.create(request);
      } catch (error: any) {
        lastError = error;
        if (!isRetryableOpenAIError(error) || attempt === maxAttempts - 1) {
          break;
        }
        const delayMs = backoffWithJitter(attempt);
        await sleep(delayMs);
        attempt += 1;
      }
    }

    const requestId = lastError?.request_id || lastError?.error?.request_id;
    if (requestId && typeof lastError?.message === "string") {
      lastError.message += ` (request_id: ${requestId})`;
    }
    throw lastError;
  }
}

function clampTopK(value: number): number {
  if (!Number.isFinite(value)) return 5;
  return Math.max(1, Math.min(5, Math.floor(value)));
}

function isRetryableOpenAIError(error: any): boolean {
  const status = error?.status ?? error?.error?.status;
  const type = error?.error?.type;
  if (type === "server_error") return true;
  if (typeof status === "number" && status >= 500) return true;
  if (status === 429) return true;
  return false;
}

function backoffWithJitter(attempt: number): number {
  const base = 300;
  const max = 2000;
  const exp = Math.min(max, base * Math.pow(2, attempt));
  return exp + Math.floor(Math.random() * 250);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
