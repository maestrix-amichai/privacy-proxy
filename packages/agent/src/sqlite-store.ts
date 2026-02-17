import Database from 'better-sqlite3';
import type { EntityType, ObfuscationStore } from '@privacy-proxy/core';
import { ALL_ENTITY_TYPES } from '@privacy-proxy/core';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

/**
 * SQLite-backed implementation of ObfuscationStore.
 * Stores keyword mappings, LLM detection cache, and agent configuration locally.
 */
export class SqliteStore implements ObfuscationStore {
  private db: Database.Database;

  constructor(dbPath?: string) {
    const resolvedPath = dbPath ?? SqliteStore.getDefaultDbPath();

    // Ensure directory exists
    const dir = path.dirname(resolvedPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new Database(resolvedPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.initSchema();
  }

  static getDefaultDbPath(): string {
    const dataDir = path.join(os.homedir(), '.privacy-proxy');
    return path.join(dataDir, 'data.db');
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS obfuscation_map (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL,
        original_value TEXT NOT NULL,
        token TEXT NOT NULL,
        detected_by TEXT NOT NULL DEFAULT 'heuristic',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(entity_type, original_value)
      );

      CREATE INDEX IF NOT EXISTS idx_obfuscation_map_type
        ON obfuscation_map(entity_type);

      CREATE INDEX IF NOT EXISTS idx_obfuscation_map_token
        ON obfuscation_map(token);

      CREATE TABLE IF NOT EXISTS llm_entity_cache (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        text_hash TEXT NOT NULL,
        detected_entities TEXT NOT NULL,
        model_name TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(text_hash, model_name)
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  // --- ObfuscationStore interface ---

  loadAllMappings(): Map<EntityType, Map<string, string>> {
    const result = new Map<EntityType, Map<string, string>>();
    for (const type of ALL_ENTITY_TYPES) {
      result.set(type, new Map());
    }

    const rows = this.db.prepare(
      'SELECT entity_type, original_value, token FROM obfuscation_map'
    ).all() as { entity_type: string; original_value: string; token: string }[];

    for (const row of rows) {
      const typeMap = result.get(row.entity_type as EntityType);
      if (typeMap) {
        typeMap.set(row.original_value, row.token);
      }
    }

    return result;
  }

  getMapping(originalValue: string, entityType: EntityType): string | null {
    const row = this.db.prepare(
      'SELECT token FROM obfuscation_map WHERE entity_type = ? AND original_value = ?'
    ).get(entityType, originalValue) as { token: string } | undefined;
    return row?.token ?? null;
  }

  saveMapping(originalValue: string, entityType: EntityType, token: string, detectedBy: 'heuristic' | 'llm' | 'manual'): void {
    this.db.prepare(
      `INSERT INTO obfuscation_map (entity_type, original_value, token, detected_by)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(entity_type, original_value) DO NOTHING`
    ).run(entityType, originalValue, token, detectedBy);
  }

  getMaxCounter(entityType: EntityType): number {
    const row = this.db.prepare(
      `SELECT token FROM obfuscation_map WHERE entity_type = ? ORDER BY id DESC LIMIT 1`
    ).get(entityType) as { token: string } | undefined;

    if (!row) return 0;

    // Extract counter from token format [TYPE_NNN]
    const match = row.token.match(/_(\d+)\]$/);
    return match ? parseInt(match[1], 10) : 0;
  }

  // --- LLM Cache ---

  getCachedDetection(textHash: string, modelName: string): string | null {
    const row = this.db.prepare(
      'SELECT detected_entities FROM llm_entity_cache WHERE text_hash = ? AND model_name = ?'
    ).get(textHash, modelName) as { detected_entities: string } | undefined;
    return row?.detected_entities ?? null;
  }

  saveCachedDetection(textHash: string, modelName: string, entities: string): void {
    this.db.prepare(
      `INSERT INTO llm_entity_cache (text_hash, model_name, detected_entities)
       VALUES (?, ?, ?)
       ON CONFLICT(text_hash, model_name) DO UPDATE SET
         detected_entities = excluded.detected_entities,
         created_at = CURRENT_TIMESTAMP`
    ).run(textHash, modelName, entities);
  }

  // --- Settings ---

  getSetting(key: string): string | null {
    const row = this.db.prepare(
      'SELECT value FROM settings WHERE key = ?'
    ).get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  saveSetting(key: string, value: string): void {
    this.db.prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(key, value);
  }

  // --- Stats ---

  getMappingCount(): number {
    const row = this.db.prepare(
      'SELECT COUNT(*) as count FROM obfuscation_map'
    ).get() as { count: number };
    return row.count;
  }

  getMappingCountByType(): Record<string, number> {
    const rows = this.db.prepare(
      'SELECT entity_type, COUNT(*) as count FROM obfuscation_map GROUP BY entity_type'
    ).all() as { entity_type: string; count: number }[];

    const result: Record<string, number> = {};
    for (const row of rows) {
      result[row.entity_type] = row.count;
    }
    return result;
  }

  /**
   * Get all mappings as a flat list (for export/API).
   */
  getAllMappings(): { entityType: string; originalValue: string; token: string; detectedBy: string }[] {
    return this.db.prepare(
      'SELECT entity_type as entityType, original_value as originalValue, token, detected_by as detectedBy FROM obfuscation_map ORDER BY entity_type, id'
    ).all() as { entityType: string; originalValue: string; token: string; detectedBy: string }[];
  }

  close(): void {
    this.db.close();
  }
}
