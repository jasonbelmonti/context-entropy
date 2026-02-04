export interface GenerateOptions {
  model: string;
  temperature?: number;
  maxTokens?: number;
  topK?: number;
  useResponses?: boolean;
}

export interface TokenLogProb {
  token: string;
  logprob: number;
  topAlternatives?: Array<{ token: string; logprob: number }>;
}

export interface LogProbsResponse {
  content: string;
  tokens: TokenLogProb[];
  metadata: {
    model: string;
    timestamp: number;
    tokenCount: number;
    provider: string;
    topKRequested?: number;
    topKUsed?: number;
    maxTokensRequested?: number;
    api?: "chat" | "responses";
  };
}

export interface LogProbsProvider {
  name: string;
  generateWithLogProbs(prompt: string, options: GenerateOptions): Promise<LogProbsResponse>;
}
