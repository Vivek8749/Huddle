import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  type BatchWriteCommandOutput,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  type QueryCommandInput,
  UpdateCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { ConditionFailedError, type Item, type PutOptions, type Table } from './table.js';

/** Amazon DynamoDB single-table backend (on-demand billing; see infra/template.yaml). */
export class DynamoTable implements Table {
  private readonly doc: DynamoDBDocumentClient;

  constructor(private readonly tableName: string, region: string) {
    this.doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async get(PK: string, SK: string): Promise<Item | undefined> {
    const out = await this.doc.send(new GetCommand({ TableName: this.tableName, Key: { PK, SK } }));
    return out.Item as Item | undefined;
  }

  async put(item: Item, options: PutOptions = {}): Promise<void> {
    let ConditionExpression: string | undefined;
    let ExpressionAttributeNames: Record<string, string> | undefined;
    let ExpressionAttributeValues: Record<string, unknown> | undefined;
    if (options.ifNotExists) {
      ConditionExpression = 'attribute_not_exists(PK)';
    } else if (options.ifMatch) {
      ConditionExpression = '#attr = :expected';
      ExpressionAttributeNames = { '#attr': options.ifMatch.attr };
      ExpressionAttributeValues = { ':expected': options.ifMatch.value };
    }
    try {
      const put = { TableName: this.tableName, Item: item, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues };
      if (options.history) {
        await this.doc.send(new TransactWriteCommand({ TransactItems: [
          { Put: put },
          { Put: { TableName: this.tableName, Item: options.history, ConditionExpression: 'attribute_not_exists(PK)' } },
        ] }));
      } else {
        await this.doc.send(new PutCommand(put));
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'TransactionCanceledException' &&
          err.message.includes('ConditionalCheckFailed')) throw new ConditionFailedError();
      if (err instanceof ConditionalCheckFailedException) throw new ConditionFailedError();
      throw err;
    }
  }

  query(PK: string, skPrefix?: string): Promise<Item[]> {
    return this.queryAll({
      TableName: this.tableName,
      KeyConditionExpression: skPrefix ? 'PK = :pk AND begins_with(SK, :sk)' : 'PK = :pk',
      ExpressionAttributeValues: skPrefix ? { ':pk': PK, ':sk': skPrefix } : { ':pk': PK },
    });
  }

  queryIndex(GSI1PK: string): Promise<Item[]> {
    return this.queryAll({
      TableName: this.tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: { ':pk': GSI1PK },
    });
  }

  async delete(PK: string, SK: string): Promise<void> {
    await this.doc.send(new DeleteCommand({ TableName: this.tableName, Key: { PK, SK } }));
  }

  async putMany(items: Item[]): Promise<void> {
    for (let i = 0; i < items.length; i += 25) {
      let pending: Record<string, any> | undefined = {
        [this.tableName]: items.slice(i, i + 25).map((Item) => ({ PutRequest: { Item } })),
      };
      for (let attempt = 0; pending && Object.keys(pending).length && attempt < 5; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 100 * 2 ** attempt));
        const out: BatchWriteCommandOutput = await this.doc.send(new BatchWriteCommand({ RequestItems: pending }));
        pending = out.UnprocessedItems;
      }
      if (pending && Object.keys(pending).length) throw new Error('DynamoDB batch write left unprocessed items');
    }
  }

  async increment(PK: string, SK: string, expiresAt: number): Promise<number> {
    const out = await this.doc.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK, SK },
        UpdateExpression: 'ADD #count :one SET #expiresAt = :expiresAt',
        ExpressionAttributeNames: { '#count': 'count', '#expiresAt': 'expiresAt' },
        ExpressionAttributeValues: { ':one': 1, ':expiresAt': expiresAt },
        ReturnValues: 'UPDATED_NEW',
      }),
    );
    return Number(out.Attributes?.count ?? 1);
  }

  private async queryAll(input: QueryCommandInput): Promise<Item[]> {
    const items: Item[] = [];
    let ExclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const out = await this.doc.send(new QueryCommand({ ...input, ExclusiveStartKey }));
      items.push(...((out.Items ?? []) as Item[]));
      ExclusiveStartKey = out.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  }
}
