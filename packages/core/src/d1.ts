import type { Executor, Statement } from './db.js';

export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  all<T>(): Promise<{ results?: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1Like {
  prepare(query: string): D1StatementLike;
  batch(statements: D1StatementLike[]): Promise<unknown>;
}

export function d1Executor(database: D1Like): Executor {
  const statement = (item: Statement) => database.prepare(item.sql).bind(...(item.params ?? []));
  return {
    async all<T>(sql: string, params: unknown[] = []) {
      const result = await statement({ sql, params }).all<T>();
      return result.results ?? [];
    },
    async get<T>(sql: string, params: unknown[] = []) {
      return (await statement({ sql, params }).first<T>()) ?? null;
    },
    async run(sql: string, params: unknown[] = []) {
      const result = await statement({ sql, params }).run();
      return { changes: result.meta?.changes ?? 0 };
    },
    async batch(statements: Statement[]) {
      if (!statements.length) return;
      await database.batch(statements.map(statement));
    }
  };
}
