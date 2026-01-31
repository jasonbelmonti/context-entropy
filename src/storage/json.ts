import type { BenchmarkResult } from "../types";

export async function exportToJSON(result: BenchmarkResult, path: string): Promise<void> {
  const json = JSON.stringify(result, null, 2);
  await Bun.write(path, json);
}

export async function loadFromJSON(path: string): Promise<BenchmarkResult> {
  const file = Bun.file(path);
  const content = await file.text();
  return JSON.parse(content);
}
