const SECRET_TABLES = new Set(['sessions', 'credentials', 'recovery_codes', 'webauthn_challenges', 'import_previews']);

export function backupDocument(input: {
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
}): { version: 1; exportedAt: string; tables: Record<string, Record<string, unknown>[]> } {
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const [name, rows] of Object.entries(input.tables)) {
    if (SECRET_TABLES.has(name)) continue;
    tables[name] = rows.map((row) => {
      const copy: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row)) {
        if (key === 'ciphertext' || key === 'nonce' || key === 'public_key' || key === 'token_hash' || key === 'code_hash') continue;
        copy[key] = value;
      }
      return copy;
    });
  }
  return { version: 1, exportedAt: input.exportedAt, tables };
}
