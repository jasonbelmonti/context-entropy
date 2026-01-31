export const SCHEMA = `
CREATE TABLE IF NOT EXISTS benchmark_runs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  timestamp INTEGER NOT NULL,
  config TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  prompt_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  content TEXT NOT NULL,
  is_hallucination INTEGER NOT NULL,
  hallucination_score REAL NOT NULL,
  timestamp INTEGER NOT NULL,
  FOREIGN KEY (run_id) REFERENCES benchmark_runs(id)
);

CREATE TABLE IF NOT EXISTS token_metrics (
  id TEXT PRIMARY KEY,
  response_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  token TEXT NOT NULL,
  logprob REAL NOT NULL,
  entropy REAL NOT NULL,
  perplexity REAL NOT NULL,
  normalized_entropy REAL NOT NULL,
  variance REAL NOT NULL,
  top_k_mass REAL NOT NULL,
  kl_divergence REAL NOT NULL,
  gini_coefficient REAL NOT NULL,
  FOREIGN KEY (response_id) REFERENCES responses(id)
);

CREATE TABLE IF NOT EXISTS aggregate_metrics (
  id TEXT PRIMARY KEY,
  response_id TEXT NOT NULL,
  granularity TEXT NOT NULL,
  window_size INTEGER,
  avg_entropy REAL NOT NULL,
  max_entropy REAL NOT NULL,
  min_entropy REAL NOT NULL,
  avg_perplexity REAL NOT NULL,
  max_perplexity REAL NOT NULL,
  min_perplexity REAL NOT NULL,
  FOREIGN KEY (response_id) REFERENCES responses(id)
);

CREATE INDEX IF NOT EXISTS idx_responses_run_id ON responses(run_id);
CREATE INDEX IF NOT EXISTS idx_token_metrics_response_id ON token_metrics(response_id);
CREATE INDEX IF NOT EXISTS idx_aggregate_metrics_response_id ON aggregate_metrics(response_id);
`;
