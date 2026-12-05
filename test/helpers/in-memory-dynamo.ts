/** In-memory DynamoDB document client fake (shared by tests). Mirrors test/dynamic-product-management.test.ts. */
import { GetCommand, PutCommand, DeleteCommand, QueryCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";

// In-Memory DynamoDB Fake
class ConditionalFailure extends Error {
  name = "ConditionalCheckFailedException";
}

class TransactionCanceledFailure extends Error {
  name = "TransactionCanceledException";
}

interface TransactItemInput {
  Put?: {
    TableName: string;
    Item: Record<string, unknown>;
    ConditionExpression?: string;
    ExpressionAttributeValues?: Record<string, unknown>;
  };
  Delete?: {
    TableName: string;
    Key: Record<string, unknown>;
    ConditionExpression?: string;
    ExpressionAttributeValues?: Record<string, unknown>;
  };
}

interface CommandWithInput {
  input: {
    TableName?: string;
    Key?: Record<string, unknown>;
    Item?: Record<string, unknown>;
    ConditionExpression?: string;
    ExpressionAttributeValues?: Record<string, unknown>;
    IndexName?: string;
    KeyConditionExpression?: string;
    TransactItems?: TransactItemInput[];
  };
}

export class InMemoryDynamoClient {
  private tables: Map<string, Map<string, Record<string, unknown>>> = new Map();

  async send(command: CommandWithInput): Promise<Record<string, unknown>> {
    if (command instanceof TransactWriteCommand) {
      const items = command.input.TransactItems || [];

      // Pass 1: Condition checks
      for (const tItem of items) {
        if (tItem.Put) {
          const tName = tItem.Put.TableName;
          const tTable = this.tables.get(tName);
          const item = tItem.Put.Item;
          const keyStr = `${item.pk}##${item.sk}`;
          const existing = tTable?.get(keyStr);
          const cond = tItem.Put.ConditionExpression;

          if (cond === "attribute_not_exists(pk)" && existing) {
            throw new TransactionCanceledFailure("Item already exists");
          }
          if (cond?.includes("attribute_exists(pk) AND #v = :expected")) {
            if (!existing) throw new TransactionCanceledFailure("Item not found");
            const expected = tItem.Put.ExpressionAttributeValues?.[":expected"];
            if (existing.version !== expected) {
              throw new TransactionCanceledFailure("Version mismatch");
            }
          }
        }
        if (tItem.Delete) {
          const tName = tItem.Delete.TableName;
          const tTable = this.tables.get(tName);
          const key = tItem.Delete.Key!;
          const keyStr = `${key.pk}##${key.sk}`;
          const existing = tTable?.get(keyStr);
          const cond = tItem.Delete.ConditionExpression;

          if (cond?.includes("attribute_exists(pk)") && !existing) {
            throw new TransactionCanceledFailure("Item not found");
          }
          if (cond?.includes("#v = :expected")) {
            const expected = tItem.Delete.ExpressionAttributeValues?.[":expected"];
            if (existing?.version !== expected) {
              throw new TransactionCanceledFailure("Version mismatch");
            }
          }
        }
      }

      // Pass 2: Apply mutations
      for (const tItem of items) {
        if (tItem.Put) {
          const tName = tItem.Put.TableName;
          if (!this.tables.has(tName)) this.tables.set(tName, new Map());
          const item = tItem.Put.Item;
          const keyStr = `${item.pk}##${item.sk}`;
          this.tables.get(tName)!.set(keyStr, JSON.parse(JSON.stringify(item)));
        }
        if (tItem.Delete) {
          const tName = tItem.Delete.TableName;
          const key = tItem.Delete.Key!;
          const keyStr = `${key.pk}##${key.sk}`;
          this.tables.get(tName)?.delete(keyStr);
        }
      }
      return {};
    }

    if (command instanceof PutCommand) {
      const tName = command.input.TableName!;
      if (!this.tables.has(tName)) this.tables.set(tName, new Map());
      const item = command.input.Item!;
      const keyStr = `${item.pk}##${item.sk}`;
      const existing = this.tables.get(tName)!.get(keyStr);
      const cond = command.input.ConditionExpression;

      if (cond === "attribute_not_exists(pk)" && existing) {
        throw new ConditionalFailure("Item already exists");
      }
      // Optimistic concurrency (Repository.replace), as DynamoDB evaluates it.
      if (cond?.includes("attribute_exists(pk) AND #v = :expected")) {
        if (!existing || existing.version !== command.input.ExpressionAttributeValues?.[":expected"]) {
          throw new ConditionalFailure("Version mismatch");
        }
      }
      this.tables.get(tName)!.set(keyStr, JSON.parse(JSON.stringify(item)));
      return {};
    }

    if (command instanceof GetCommand) {
      const tName = command.input.TableName!;
      const key = command.input.Key!;
      const keyStr = `${key.pk}##${key.sk}`;
      const item = this.tables.get(tName)?.get(keyStr);
      return { Item: item ? JSON.parse(JSON.stringify(item)) : undefined };
    }

    if (command instanceof DeleteCommand) {
      const tName = command.input.TableName!;
      const key = command.input.Key!;
      const keyStr = `${key.pk}##${key.sk}`;
      const existingItem = this.tables.get(tName)?.get(keyStr);
      const delCond = command.input.ConditionExpression;
      if (delCond?.includes("attribute_exists(pk)") && !existingItem) throw new ConditionalFailure("Item not found");
      if (delCond?.includes("#v = :expected") && existingItem?.version !== command.input.ExpressionAttributeValues?.[":expected"]) {
        throw new ConditionalFailure("Version mismatch");
      }
      this.tables.get(tName)?.delete(keyStr);
      return {};
    }

    if (command instanceof QueryCommand) {
      const tName = command.input.TableName!;
      const tTable = this.tables.get(tName) || new Map();
      const allItems = Array.from(tTable.values());
      const values = command.input.ExpressionAttributeValues || {};
      const indexName = command.input.IndexName;
      // Same key attributes as the table and its two indexes. Index queries come back in sort-key order, as
      // DynamoDB returns them; base-table queries keep insertion order (older tests rely on it), reversed for newest-first.
      const [pkName, skName] = indexName === "GSI1" ? ["GSI1PK", "GSI1SK"] : indexName === "GSI2" ? ["GSI2PK", "GSI2SK"] : ["pk", "sk"];
      const pkVal = values[":pk"];
      const prefix = values[":prefix"] as string | undefined;
      const lo = values[":lo"] as string | undefined;
      const hi = values[":hi"] as string | undefined;
      const matched = allItems.filter((i) => {
        if (i[pkName] !== pkVal) return false;
        const sk = i[skName];
        if (prefix && (typeof sk !== "string" || !sk.startsWith(prefix))) return false;
        if (lo !== undefined && hi !== undefined && (typeof sk !== "string" || sk < lo || sk > hi)) return false;
        return true;
      });
      const key = (i: Record<string, unknown>) => String(i[skName] ?? "");
      const input = command.input as { ScanIndexForward?: boolean; Limit?: number; Select?: string; ExclusiveStartKey?: Record<string, unknown> };
      if (indexName) matched.sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0));
      if (input.ScanIndexForward === false) matched.reverse();
      if (input.Select === "COUNT") return { Count: matched.length };
      if (!indexName) return { Items: matched.map((i) => JSON.parse(JSON.stringify(i))) };
      // Index queries page like DynamoDB: Limit, then LastEvaluatedKey / ExclusiveStartKey.
      let start = 0;
      if (input.ExclusiveStartKey) {
        const at = matched.findIndex((i) => i.pk === input.ExclusiveStartKey!.pk && i.sk === input.ExclusiveStartKey!.sk);
        start = at + 1;
      }
      const page = input.Limit ? matched.slice(start, start + input.Limit) : matched.slice(start);
      const more = input.Limit !== undefined && start + input.Limit < matched.length;
      const last = page[page.length - 1];
      return {
        Items: page.map((i) => JSON.parse(JSON.stringify(i))),
        ...(more && last ? { LastEvaluatedKey: { pk: last.pk, sk: last.sk, [pkName]: last[pkName], [skName]: last[skName] } } : {}),
      };
    }

    return {};
  }

  /** Test helper: stores an item exactly as given (e.g. data written by an earlier release). */
  seed(tableName: string, item: Record<string, unknown>): void {
    if (!this.tables.has(tableName)) this.tables.set(tableName, new Map());
    this.tables.get(tableName)!.set(`${item.pk}##${item.sk}`, JSON.parse(JSON.stringify(item)));
  }

  /** Test helper: snapshot of every stored item. */
  dump(tableName: string): Record<string, unknown>[] {
    return Array.from(this.tables.get(tableName)?.values() ?? []).map((i) => JSON.parse(JSON.stringify(i)));
  }
}
