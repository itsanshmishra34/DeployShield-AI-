import type { IncidentRecord, OrderRecord, ReleaseEvent } from '../src/types.ts';
import { logStructured } from './logger.ts';

export type PersistenceMode = 'in_memory' | 'dynamodb';

export interface RestoredStatePayload {
  incidents: IncidentRecord[];
  orders: OrderRecord[];
  releaseEvents: ReleaseEvent[];
}

export interface PersistenceSnapshot {
  configuredMode: PersistenceMode;
  activeMode: PersistenceMode;
  tableName: string | null;
  region: string | null;
  verified: boolean;
  restoredOnStartup: boolean;
  restoredCounts: {
    incidents: number;
    orders: number;
    releaseEvents: number;
  };
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface PersistenceAdapter {
  getSnapshot(): PersistenceSnapshot;
  loadPersistedState(): Promise<RestoredStatePayload | null>;
  persistIncident(incident: IncidentRecord): Promise<void>;
  persistOrder(order: OrderRecord): Promise<void>;
  persistReleaseEvent(event: ReleaseEvent): Promise<void>;
}

/**
 * In-memory persistence adapter (default).
 * Requires zero AWS credentials, external databases, or additional server processes.
 */
class InMemoryPersistenceAdapter implements PersistenceAdapter {
  private lastSyncAt: string | null = null;

  getSnapshot(): PersistenceSnapshot {
    return {
      configuredMode: 'in_memory',
      activeMode: 'in_memory',
      tableName: null,
      region: null,
      verified: true,
      restoredOnStartup: false,
      restoredCounts: { incidents: 0, orders: 0, releaseEvents: 0 },
      lastSyncAt: this.lastSyncAt,
      lastError: null,
    };
  }

  async loadPersistedState(): Promise<RestoredStatePayload | null> {
    return null;
  }

  async persistIncident(_incident: IncidentRecord): Promise<void> {
    this.lastSyncAt = new Date().toISOString();
  }

  async persistOrder(_order: OrderRecord): Promise<void> {
    this.lastSyncAt = new Date().toISOString();
  }

  async persistReleaseEvent(_event: ReleaseEvent): Promise<void> {
    this.lastSyncAt = new Date().toISOString();
  }
}

/**
 * Optional Amazon DynamoDB persistence adapter.
 * Activated ONLY when PERSISTENCE_BACKEND=dynamodb and DYNAMODB_TABLE_NAME + AWS_REGION are set.
 * Uses @aws-sdk/client-dynamodb and @aws-sdk/lib-dynamodb and falls back cleanly to in-memory
 * execution without crashing when AWS IAM credentials or table permissions are absent.
 */
class OptionalDynamoDbPersistenceAdapter implements PersistenceAdapter {
  private tableName: string;
  private region: string;
  private verified = false;
  private restoredOnStartup = false;
  private restoredCounts = { incidents: 0, orders: 0, releaseEvents: 0 };
  private lastSyncAt: string | null = null;
  private lastError: string | null = null;
  private clientPromise: Promise<{
    send: (command: unknown) => Promise<unknown>;
    PutCommand: new (input: Record<string, unknown>) => unknown;
    ScanCommand: new (input: Record<string, unknown>) => unknown;
  } | null> | null = null;

  constructor(tableName: string, region: string) {
    this.tableName = tableName;
    this.region = region;
  }

  private async getClient() {
    if (!this.clientPromise) {
      this.clientPromise = (async () => {
        try {
          const dynamoPkg = '@aws-sdk/client-dynamodb';
          const docPkg = '@aws-sdk/lib-dynamodb';
          const dynamoMod = (await import(/* @vite-ignore */ dynamoPkg)) as {
            DynamoDBClient: new (cfg: { region: string }) => unknown;
          };
          const docMod = (await import(/* @vite-ignore */ docPkg)) as {
            DynamoDBDocumentClient: {
              from: (
                client: unknown,
                opts: { marshallOptions: { removeUndefinedValues: boolean } }
              ) => { send: (cmd: unknown) => Promise<unknown> };
            };
            PutCommand: new (input: Record<string, unknown>) => unknown;
            ScanCommand: new (input: Record<string, unknown>) => unknown;
          };
          const lowLevel = new dynamoMod.DynamoDBClient({ region: this.region });
          const docClient = docMod.DynamoDBDocumentClient.from(lowLevel, {
            marshallOptions: { removeUndefinedValues: true },
          });
          return {
            send: (command: unknown) => docClient.send(command),
            PutCommand: docMod.PutCommand,
            ScanCommand: docMod.ScanCommand,
          };
        } catch (err) {
          this.lastError =
            err instanceof Error
              ? `DynamoDB SDK or credentials unavailable (${err.message}). Continuing in-memory.`
              : 'DynamoDB adapter unavailable in this runtime. Continuing in-memory.';
          logStructured('warn', 'dynamodb_fallback', this.lastError, {
            tableName: this.tableName,
            region: this.region,
          });
          return null;
        }
      })();
    }
    return this.clientPromise;
  }

  async loadPersistedState(): Promise<RestoredStatePayload | null> {
    const client = await this.getClient();
    if (!client) return null;

    try {
      const command = new client.ScanCommand({
        TableName: this.tableName,
        Limit: 250,
      });
      const response = (await client.send(command)) as {
        Items?: Array<{ itemType?: string; payload?: unknown }>;
      };

      const incidents: IncidentRecord[] = [];
      const orders: OrderRecord[] = [];
      const releaseEvents: ReleaseEvent[] = [];

      for (const item of response.Items ?? []) {
        if (!item?.payload || typeof item.payload !== 'object') continue;
        if (item.itemType === 'incident') {
          incidents.push(item.payload as IncidentRecord);
        } else if (item.itemType === 'order') {
          orders.push(item.payload as OrderRecord);
        } else if (item.itemType === 'release_event') {
          releaseEvents.push(item.payload as ReleaseEvent);
        }
      }

      incidents.sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
      orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      releaseEvents.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

      this.verified = true;
      this.restoredOnStartup = true;
      this.restoredCounts = {
        incidents: incidents.length,
        orders: orders.length,
        releaseEvents: releaseEvents.length,
      };
      this.lastSyncAt = new Date().toISOString();
      this.lastError = null;

      logStructured('info', 'dynamodb_state_restored', 'Restored state records from DynamoDB.', {
        tableName: this.tableName,
        incidents: incidents.length,
        orders: orders.length,
        releaseEvents: releaseEvents.length,
      });

      return { incidents, orders, releaseEvents };
    } catch (err) {
      this.verified = false;
      this.lastError =
        err instanceof Error ? err.message : 'DynamoDB state restoration failed.';
      logStructured('warn', 'dynamodb_restore_failed', this.lastError, {
        tableName: this.tableName,
        region: this.region,
      });
      return null;
    }
  }

  private async putItem(pk: string, sk: string, itemType: string, payload: unknown): Promise<void> {
    const client = await this.getClient();
    if (!client) return;

    try {
      const command = new client.PutCommand({
        TableName: this.tableName,
        Item: {
          pk,
          sk,
          itemType,
          updatedAt: new Date().toISOString(),
          payload,
        },
      });
      await client.send(command);
      this.verified = true;
      this.lastSyncAt = new Date().toISOString();
      this.lastError = null;
    } catch (err) {
      this.verified = false;
      this.lastError =
        err instanceof Error ? err.message : 'DynamoDB PutItem request failed.';
      logStructured('warn', 'dynamodb_write_failed', this.lastError, {
        tableName: this.tableName,
        itemType,
      });
    }
  }

  getSnapshot(): PersistenceSnapshot {
    return {
      configuredMode: 'dynamodb',
      activeMode: this.verified ? 'dynamodb' : 'in_memory',
      tableName: this.tableName,
      region: this.region,
      verified: this.verified,
      restoredOnStartup: this.restoredOnStartup,
      restoredCounts: { ...this.restoredCounts },
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
    };
  }

  async persistIncident(incident: IncidentRecord): Promise<void> {
    await this.putItem(`INCIDENT#${incident.id}`, `DETECTED#${incident.detectedAt}`, 'incident', incident);
  }

  async persistOrder(order: OrderRecord): Promise<void> {
    await this.putItem(`ORDER#${order.id}`, `CREATED#${order.createdAt}`, 'order', order);
  }

  async persistReleaseEvent(event: ReleaseEvent): Promise<void> {
    await this.putItem(`EVENT#${event.id}`, `TS#${event.timestamp}`, 'release_event', event);
  }
}

export function createPersistenceAdapter(): PersistenceAdapter {
  const requested = (process.env.PERSISTENCE_BACKEND || 'in_memory').toLowerCase();
  const tableName = process.env.DYNAMODB_TABLE_NAME?.trim() || '';
  const region = process.env.AWS_REGION?.trim() || '';

  if (requested === 'dynamodb' && tableName && region) {
    logStructured('info', 'persistence_configured', 'Optional Amazon DynamoDB adapter configured.', {
      tableName,
      region,
    });
    return new OptionalDynamoDbPersistenceAdapter(tableName, region);
  }

  return new InMemoryPersistenceAdapter();
}

export const persistenceAdapter = createPersistenceAdapter();
