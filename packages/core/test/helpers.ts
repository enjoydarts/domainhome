import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { Executor } from '../src/db.js';

function sqlValues(params: unknown[] = []): SQLInputValue[] {
  return params.map((value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' || value instanceof Uint8Array) return value;
    throw new Error('sql_param');
  });
}

export function memoryExecutor(): Executor {
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync(new URL('../../../migrations/0001_init.sql', import.meta.url), 'utf8'));
  return {
    async all<T>(sql: string, params: unknown[] = []) {
      return database.prepare(sql).all(...sqlValues(params)) as T[];
    },
    async get<T>(sql: string, params: unknown[] = []) {
      return ((database.prepare(sql).get(...sqlValues(params)) as T | undefined) ?? null);
    },
    async run(sql: string, params: unknown[] = []) {
      const result = database.prepare(sql).run(...sqlValues(params));
      return { changes: Number(result.changes) };
    },
    async batch(statements) {
      database.exec('BEGIN');
      try {
        for (const statement of statements) database.prepare(statement.sql).run(...sqlValues(statement.params));
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    }
  };
}

let sequence = 0;
export function ids(): string {
  sequence += 1;
  return `id-${sequence}`;
}
