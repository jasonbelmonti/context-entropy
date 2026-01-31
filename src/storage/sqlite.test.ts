import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { initDatabase } from "./sqlite";

test("initDatabase - creates tables", () => {
  const db = new Database(":memory:");
  initDatabase(db);

  const tables = db.query("SELECT name FROM sqlite_master WHERE type='table'").all();
  const tableNames = tables.map((t: any) => t.name);

  expect(tableNames).toContain("benchmark_runs");
  expect(tableNames).toContain("responses");
  expect(tableNames).toContain("token_metrics");
  expect(tableNames).toContain("aggregate_metrics");
});
