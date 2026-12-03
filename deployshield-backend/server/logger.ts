import crypto from 'node:crypto';
import type { StructuredLogItem } from '../src/types.ts';

export type LogLevel = 'info' | 'warn' | 'error';

const REDACTED_KEYS = new Set([
  'apikey',
  'api_key',
  'gemini_api_key',
  'authorization',
  'token',
  'secret',
  'password',
  'aws_secret_access_key',
  'aws_session_token',
  'github_token',
  'github_pat',
  'client_secret',
]);

function redact(text:string) {
  return text.replace(/(Bearer\s+)[^\s,;]+/gi,'$1[REDACTED]')
    .replace(/(?:gh[pousr]_[a-zA-Z0-9]{15,}|github_pat_[a-zA-Z0-9_]{20,}|AKIA[A-Z0-9]{16})/g,'[REDACTED]');
}

function sanitizeMeta(meta?: Record<string, unknown>, depth=0): Record<string, unknown> {
  if (!meta) return {};
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      cleaned[key] = '[REDACTED]';
    } else if (value instanceof Error) {
      cleaned[key] = redact(value.message);
    } else if (typeof value === 'string') {
      cleaned[key] = redact(value);
    } else if (value && typeof value === 'object') {
      cleaned[key] = depth < 3 ? sanitizeMeta({...value},depth+1) : '[omitted]';
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export type LogEntry = StructuredLogItem;

const recentStructuredLogs: LogEntry[] = [];
const MAX_BUFFER = 400;

export function logStructured(
  level: LogLevel,
  event: string,
  message: string,
  meta?: Record<string, unknown>
): LogEntry {
  const cleanedMeta = sanitizeMeta(meta);
  const correlationId =
    typeof cleanedMeta.correlationId === 'string' && cleanedMeta.correlationId.length > 0
      ? cleanedMeta.correlationId
      : typeof cleanedMeta.requestId === 'string' && cleanedMeta.requestId.length > 0
        ? cleanedMeta.requestId
        : typeof cleanedMeta.incidentId === 'string' && cleanedMeta.incidentId.length > 0
          ? cleanedMeta.incidentId
          : typeof cleanedMeta.eventId === 'string' && cleanedMeta.eventId.length > 0
            ? cleanedMeta.eventId
            : `CORR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const entry: LogEntry = {
    id: `LOG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    timestamp: new Date().toISOString(),
    level,
    service: process.env.SERVICE_NAME || 'deployshield-ai',
    environment: process.env.NODE_ENV || 'development',
    event,
    message: redact(message),
    correlationId,
    workspaceId:
      typeof cleanedMeta.workspaceId === 'string' ? cleanedMeta.workspaceId : undefined,
    projectId:
      typeof cleanedMeta.projectId === 'string' ? cleanedMeta.projectId : undefined,
    meta: cleanedMeta,
  };

  recentStructuredLogs.unshift(entry);
  if (recentStructuredLogs.length > MAX_BUFFER) {
    recentStructuredLogs.length = MAX_BUFFER;
  }

  const useJson =
    process.env.LOG_FORMAT === 'json' || process.env.NODE_ENV === 'production';

  const output = useJson
    ? JSON.stringify({
        id: entry.id,
        timestamp: entry.timestamp,
        level: entry.level,
        service: entry.service,
        environment: entry.environment,
        event: entry.event,
        message: entry.message,
        correlationId: entry.correlationId,
        ...entry.meta,
      })
    : `[${entry.timestamp}] ${entry.level.toUpperCase()} (${entry.event}) ${entry.message}`;

  if (level === 'error') {
    console.error(output);
  } else if (level === 'warn') {
    console.warn(output);
  } else {
    console.log(output);
  }

  return entry;
}

export function getRecentStructuredLogs(limit = 50): LogEntry[] {
  return recentStructuredLogs.slice(0, Math.max(1, Math.min(400, limit)));
}

export function queryStructuredLogs(filters: {
  workspaceId?: string;
  sinceIso?: string;
  level?: 'all' | LogLevel;
  search?: string;
  correlationId?: string;
  event?: string;
  windowMinutes?: number;
  limit?: number;
}): LogEntry[] {
  const now = Date.now();
  const cutoff =
    filters.windowMinutes && filters.windowMinutes > 0
      ? now - filters.windowMinutes * 60 * 1000
      : 0;
  const searchLower = filters.search?.trim().toLowerCase() ?? '';
  const corrLower = filters.correlationId?.trim().toLowerCase() ?? '';
  const eventLower = filters.event?.trim().toLowerCase() ?? '';
  const maxItems = Math.max(1, Math.min(300, filters.limit ?? 120));

  const matched: LogEntry[] = [];
  for (const item of recentStructuredLogs) {
    if (filters.workspaceId && item.workspaceId !== filters.workspaceId) continue;
    if (filters.sinceIso && Date.parse(item.timestamp) < Date.parse(filters.sinceIso)) continue;
    if (filters.level && filters.level !== 'all' && item.level !== filters.level) {
      continue;
    }
    if (cutoff > 0) {
      const ts = new Date(item.timestamp).getTime();
      if (Number.isFinite(ts) && ts < cutoff) continue;
    }
    if (corrLower && !item.correlationId.toLowerCase().includes(corrLower)) {
      continue;
    }
    if (eventLower && item.event.toLowerCase() !== eventLower) {
      continue;
    }
    if (searchLower) {
      const haystack = `${item.message} ${item.event} ${item.correlationId} ${JSON.stringify(item.meta)}`.toLowerCase();
      if (!haystack.includes(searchLower)) continue;
    }
    matched.push(item);
    if (matched.length >= maxItems) break;
  }

  return matched;
}
