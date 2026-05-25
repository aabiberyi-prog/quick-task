import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = dirname(fileURLToPath(import.meta.url));

export function openDatabase(databasePath) {
  const db = new Database(databasePath);
  db.pragma('foreign_keys = ON');
  return db;
}

export function migrate(db) {
  const migration = readFileSync(join(currentDir, 'migrations', '001_init.sql'), 'utf8');
  db.exec(migration);
}

export function nowIso() {
  return new Date().toISOString();
}
