export interface TokenMetrics {
  position: number;
  token: string;
  logprob: number;
  entropy: number;
  perplexity: number;
  normalizedEntropy: number;
  variance: number;
  topKMass: number;
  klDivergence: number;
  giniCoefficient: number;
}

export interface WindowMetrics extends Omit<TokenMetrics, 'position' | 'token' | 'logprob'> {
  startPosition: number;
  endPosition: number;
  windowSize: number;
}

export interface ResponseMetrics extends Omit<TokenMetrics, 'position' | 'token' | 'logprob'> {
  tokenCount: number;
  avgEntropy: number;
  maxEntropy: number;
  minEntropy: number;
  stdDevEntropy: number;
}

export interface MetricsResult {
  tokenLevel: TokenMetrics[];
  windowLevel: WindowMetrics[];
  responseLevel: ResponseMetrics;
}

export interface MetricsOptions {
  granularity: Array<'token' | 'window' | 'response'>;
  windowSize?: number;
  metrics?: Array<'entropy' | 'perplexity' | 'normalized' | 'variance' | 'topk' | 'kl' | 'gini'>;
}
