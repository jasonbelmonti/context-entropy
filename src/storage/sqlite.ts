import { Database } from "bun:sqlite";
import { SCHEMA } from "./schema";

export function initDatabase(db: Database): void {
  db.exec(SCHEMA);
}

export function openDatabase(path: string = ".context-entropy.db"): Database {
  const db = new Database(path);
  initDatabase(db);
  return db;
}
