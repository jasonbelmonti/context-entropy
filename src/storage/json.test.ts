import { test, expect } from "bun:test";
import { exportToJSON, loadFromJSON } from "./json";
import type { BenchmarkResult } from "../types";

test("exportToJSON - exports to file", async () => {
  const result: BenchmarkResult = {
    runId: "test-run",
    benchmarkName: "Test Benchmark",
    timestamp: Date.now(),
    responses: [],
  };

  const path = "/tmp/test-export.json";
  await exportToJSON(result, path);

  const file = Bun.file(path);
  const content = await file.text();
  const parsed = JSON.parse(content);

  expect(parsed.runId).toBe("test-run");
  expect(parsed.benchmarkName).toBe("Test Benchmark");
});

test("loadFromJSON - loads from file", async () => {
  const result: BenchmarkResult = {
    runId: "test-run-2",
    benchmarkName: "Test Benchmark 2",
    timestamp: Date.now(),
    responses: [],
  };

  const path = "/tmp/test-load.json";
  await exportToJSON(result, path);
  const loaded = await loadFromJSON(path);

  expect(loaded.runId).toBe("test-run-2");
  expect(loaded.benchmarkName).toBe("Test Benchmark 2");
  expect(loaded.responses).toHaveLength(0);
});
