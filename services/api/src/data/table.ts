/**
 * The few key-value operations the repository needs from a DynamoDB single table.
 * Implemented by DynamoTable (AWS) and FileTable (local development, tests).
 */

export interface Item {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
  [attr: string]: unknown;
}

export interface PutOptions {
  /** Insert an accompanying history row atomically with the guarded write. */
  history?: Item;
  /** Fail if an item with this key already exists. */
  ifNotExists?: boolean;
  /** Optimistic locking: fail unless the stored item's attribute equals this value. */
  ifMatch?: { attr: string; value: unknown };
}

export class ConditionFailedError extends Error {
  constructor() {
    super('Condition check failed');
  }
}

export interface Table {
  get(PK: string, SK: string): Promise<Item | undefined>;
  put(item: Item, options?: PutOptions): Promise<void>;
  /** Items in a partition, optionally limited to sort keys with a prefix, ascending by SK. */
  query(PK: string, skPrefix?: string): Promise<Item[]>;
  /** Items whose GSI1PK equals the value, ascending by GSI1SK. */
  queryIndex(GSI1PK: string): Promise<Item[]>;
  delete(PK: string, SK: string): Promise<void>;
  putMany(items: Item[]): Promise<void>;
  /**
   * Atomically add 1 to a counter item (created on first use) and return the new count.
   * `expiresAt` (epoch seconds) lets DynamoDB's TTL delete old counters for free.
   */
  increment(PK: string, SK: string, expiresAt: number): Promise<number>;
}
