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
    const api = this.resolveApi(options);
    if (api === "responses") {
      return this.generateWithResponses(prompt, options);
    }

    return this.generateWithChat(prompt, options);
  }

  private async generateWithChat(prompt: string, options: GenerateOptions): Promise<LogProbsResponse> {
    const topKRequested = options.topK ?? 5;
    const topKUsed = clampTopKChat(topKRequested);
    const request = this.buildChatRequest(prompt, options, topKUsed);

    try {
      const response = await this.createWithRetry(request, "chat");
      return this.parseChatResponse(response, options.model, topKRequested, topKUsed, options.maxTokens);
    } catch (error: any) {
      if (this.shouldRetryWithMaxCompletionTokens(error, request, options)) {
        const retryRequest = { ...request };
        delete (retryRequest as any).max_tokens;
        (retryRequest as any).max_completion_tokens = options.maxTokens;
        const response = await this.createWithRetry(retryRequest, "chat");
        return this.parseChatResponse(response, options.model, topKRequested, topKUsed, options.maxTokens);
      }
      throw error;
    }
  }

  private async generateWithResponses(prompt: string, options: GenerateOptions): Promise<LogProbsResponse> {
    const topKRequested = options.topK ?? 5;
    const topKUsed = clampTopKResponses(topKRequested);
    const request = this.buildResponsesRequest(prompt, options, topKUsed);
    const response = await this.createWithRetry(request, "responses");
    return this.parseResponsesResponse(response, options.model, topKRequested, topKUsed, options.maxTokens);
  }

  private resolveApi(options: GenerateOptions): "chat" | "responses" {
    if (typeof options.useResponses === "boolean") {
      return options.useResponses ? "responses" : "chat";
    }
    return isResponsesDefaultModel(options.model) ? "responses" : "chat";
  }

  private buildChatRequest(prompt: string, options: GenerateOptions, topKUsed: number) {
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

  private buildResponsesRequest(prompt: string, options: GenerateOptions, topKUsed: number) {
    const request: Record<string, any> = {
      model: options.model,
      temperature: options.temperature,
      input: prompt,
      include: ["message.output_text.logprobs"],
      top_logprobs: topKUsed,
    };

    if (typeof options.maxTokens === "number") {
      request.max_output_tokens = options.maxTokens;
    }

    return request;
  }

  private useMaxCompletionTokens(model: string): boolean {
    return /^gpt-5/i.test(model) || /^o\d|^o-/i.test(model);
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

  private parseChatResponse(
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

    const tokens = normalizeLogProbs(logprobsData);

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
        api: "chat",
      },
    };
  }

  private parseResponsesResponse(
    response: any,
    model: string,
    topKRequested?: number,
    topKUsed?: number,
    maxTokensRequested?: number
  ): LogProbsResponse {
    const contentParts = extractResponsesContent(response);
    const content = contentParts.map((part) => part.text).join("");
    const logprobsData = contentParts.flatMap((part) => part.logprobs ?? []);

    if (logprobsData.length === 0) {
      throw new Error(
        "OpenAI Responses API did not return logprobs. Ensure include: ['message.output_text.logprobs'] and a model that supports logprobs."
      );
    }

    const tokens = normalizeLogProbs(logprobsData);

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
        api: "responses",
      },
    };
  }

  private async createWithRetry(request: Record<string, any>, api: "chat" | "responses") {
    const maxAttempts = 3;
    let attempt = 0;
    let lastError: any;
    const send = () =>
      api === "chat"
        ? this.client.chat.completions.create(request)
        : this.client.responses.create(request);

    while (attempt < maxAttempts) {
      try {
        return await send();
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

function isResponsesDefaultModel(model: string): boolean {
  return /^gpt-5/i.test(model) || /^o\d|^o-/i.test(model);
}

function clampTopKChat(value: number): number {
  if (!Number.isFinite(value)) return 5;
  return Math.max(1, Math.min(5, Math.floor(value)));
}

function clampTopKResponses(value: number): number {
  if (!Number.isFinite(value)) return 5;
  return Math.max(1, Math.min(20, Math.floor(value)));
}

function normalizeLogProbs(logprobsData: any[]): Array<{ token: string; logprob: number; topAlternatives?: Array<{ token: string; logprob: number }> }> {
  return logprobsData.map((item: any) => {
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
}

function extractResponsesContent(response: any): Array<{ text: string; logprobs?: any[] }> {
  const output = Array.isArray(response?.output) ? response.output : [];
  const parts: Array<{ text: string; logprobs?: any[] }> = [];

  for (const item of output) {
    if (item?.type === "message" && Array.isArray(item.content)) {
      for (const content of item.content) {
        if (content?.type === "output_text") {
          parts.push({ text: content.text ?? "", logprobs: content.logprobs });
        }
      }
      continue;
    }

    if (item?.type === "output_text") {
      parts.push({ text: item.text ?? "", logprobs: item.logprobs });
    }
  }

  return parts;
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
