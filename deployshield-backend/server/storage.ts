import type { IncidentRecord, OrderRecord, ReleaseEvent } from '../src/types.ts';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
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
export class InMemoryPersistenceAdapter implements PersistenceAdapter {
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
  private client: DynamoDBDocumentClient;

  constructor(tableName: string, region: string, private readonly scope: string) {
    this.tableName = tableName;
    this.region = region;
    this.client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async loadPersistedState(): Promise<RestoredStatePayload | null> {
    try {
      const readRecent = async (type: string) => {
        const response = await this.client.send(new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'pk = :scope AND begins_with(sk, :kind)',
          ExpressionAttributeValues: { ':scope': this.scope, ':kind': type + '#' },
          ScanIndexForward: false,
          Limit: 250,
        }));
        return (response.Items ?? []).map(item => item.payload);
      };
      const [incidents, orders, releaseEvents] = await Promise.all([
        readRecent('incident') as Promise<IncidentRecord[]>,
        readRecent('order') as Promise<OrderRecord[]>,
        readRecent('release_event') as Promise<ReleaseEvent[]>,
      ]);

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

  private async putItem(id: string, time: string, itemType: string, payload: unknown): Promise<void> {

    try {
      const command = new PutCommand({
        TableName: this.tableName,
        Item: {
          pk: this.scope,
          sk: [itemType, time, id].join('#'),
          itemType,
          updatedAt: new Date().toISOString(),
          payload,
        },
      });
      await this.client.send(command);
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
    await this.putItem(incident.id, incident.detectedAt, 'incident', incident);
  }

  async persistOrder(order: OrderRecord): Promise<void> {
    await this.putItem(order.id, order.createdAt, 'order', order);
  }

  async persistReleaseEvent(event: ReleaseEvent): Promise<void> {
    await this.putItem(event.id, event.timestamp, 'release_event', event);
  }
}

export function createPersistenceAdapter(scope = 'default:default'): PersistenceAdapter {
  const requested = (process.env.PERSISTENCE_BACKEND || 'in_memory').toLowerCase();
  const tableName = process.env.DYNAMODB_TABLE_NAME?.trim() || '';
  const region = process.env.AWS_REGION?.trim() || '';

  if (requested === 'dynamodb' && tableName && region) {
    logStructured('info', 'persistence_configured', 'Optional Amazon DynamoDB adapter configured.', {
      tableName,
      region,
    });
    return new OptionalDynamoDbPersistenceAdapter(tableName, region, scope);
  }

  return new InMemoryPersistenceAdapter();
}

export const persistenceAdapter = createPersistenceAdapter();
