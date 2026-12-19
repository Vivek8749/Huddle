import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ConditionFailedError, type Item, type PutOptions, type Table } from './table.js';

/**
 * In-memory table with the same semantics as DynamoTable, optionally persisted to a
 * JSON file. Used for local development and tests so they cost nothing.
 */
export class FileTable implements Table {
  private readonly items = new Map<string, Item>();

  /** `upgrade` brings items saved by older versions up to date. */
  constructor(
    private readonly path: string | null = null,
    upgrade: (item: Item) => Item = (item) => item,
  ) {
    if (path) {
      try {
        const saved = JSON.parse(readFileSync(path, 'utf8')) as Item[];
        for (const item of saved) this.items.set(key(item.PK, item.SK), upgrade(item));
      } catch {
        // first run: no file yet
      }
    }
  }

  async get(PK: string, SK: string): Promise<Item | undefined> {
    return clone(this.items.get(key(PK, SK)));
  }

  async put(item: Item, options: PutOptions = {}): Promise<void> {
    const existing = this.items.get(key(item.PK, item.SK));
    if (options.ifNotExists && existing) throw new ConditionFailedError();
    if (options.ifMatch && existing?.[options.ifMatch.attr] !== options.ifMatch.value) throw new ConditionFailedError();
    if (options.history) {
      const historyKey = key(options.history.PK, options.history.SK);
      if (this.items.has(historyKey)) throw new ConditionFailedError();
      this.items.set(historyKey, clone(options.history)!);
    }
    this.items.set(key(item.PK, item.SK), clone(item)!);
    this.save();
  }

  async query(PK: string, skPrefix = ''): Promise<Item[]> {
    return [...this.items.values()]
      .filter((i) => i.PK === PK && i.SK.startsWith(skPrefix))
      .sort((a, b) => a.SK.localeCompare(b.SK))
      .map((i) => clone(i)!);
  }

  async queryIndex(GSI1PK: string): Promise<Item[]> {
    return [...this.items.values()]
      .filter((i) => i.GSI1PK === GSI1PK)
      .sort((a, b) => String(a.GSI1SK ?? '').localeCompare(String(b.GSI1SK ?? '')))
      .map((i) => clone(i)!);
  }

  async delete(PK: string, SK: string): Promise<void> {
    this.items.delete(key(PK, SK));
    this.save();
  }

  async putMany(items: Item[]): Promise<void> {
    for (const item of items) this.items.set(key(item.PK, item.SK), clone(item)!);
    this.save();
  }

  async increment(PK: string, SK: string, expiresAt: number): Promise<number> {
    const existing = this.items.get(key(PK, SK));
    const count = Number(existing?.count ?? 0) + 1;
    this.items.set(key(PK, SK), { PK, SK, count, expiresAt });
    this.save();
    return count;
  }

  private save(): void {
    if (!this.path) return;
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify([...this.items.values()], null, 1));
    renameSync(tmp, this.path);
  }
}

const key = (PK: string, SK: string) => `${PK}\u0000${SK}`;
const clone = <T>(value: T): T => (value === undefined ? value : structuredClone(value));
