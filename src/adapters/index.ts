import type { LogProbsProvider } from "./base";
import { AnthropicAdapter, type AnthropicConfig } from "./anthropic";
import { OpenAIAdapter, type OpenAIConfig } from "./openai";

type ProviderConfig = AnthropicConfig | OpenAIConfig;

export function createProvider(name: "anthropic", config: AnthropicConfig): AnthropicAdapter;
export function createProvider(name: "openai", config: OpenAIConfig): OpenAIAdapter;
export function createProvider(name: string, config: ProviderConfig): LogProbsProvider {
  switch (name) {
    case "anthropic":
      return new AnthropicAdapter(config as AnthropicConfig);
    case "openai":
      return new OpenAIAdapter(config as OpenAIConfig);
    default:
      throw new Error(`Unknown provider: ${name}`);
  }
}

export * from "./base";
export * from "./anthropic";
export * from "./openai";
