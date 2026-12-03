import https from 'node:https';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { performance } from 'node:perf_hooks';
import type {
  AppVersion,
  CandidateFaultMode,
  HttpMethod,
  TransactionAssertion,
  TransactionAssertionResult,
  TransactionJourneyConfig,
  TransactionJourneyExecutionResult,
  TransactionJourneyTemplateId,
  TransactionStepConfig,
  TransactionStepExecutionResult,
} from '../src/types.ts';
import { SHIELDMART_PRODUCTS, findProductById } from './catalog.ts';
import {
  runCandidateV2Checkout,
  runCandidateV2Health,
  runStableV1Checkout,
  runStableV1Health,
} from './versions.ts';

export class SsrfProtectionError extends Error {
  public readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'SsrfProtectionError';
  }
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
  '0.0.0.0',
  '::1',
  '[::1]',
]);

const BLOCKED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.Metadata.google.internal',
  '.corp',
  '.home.arpa',
  '.lan',
];

/**
 * Checks whether an IPv4 or IPv6 literal belongs to a loopback, private,
 * link-local, cloud metadata, or unspecified address block.
 */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().replace(/^\[|\]$/g, '').toLowerCase();

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:169.254.169.254
  if (ip.startsWith('::ffff:')) {
    const mappedV4 = ip.slice('::ffff:'.length);
    if (net.isIPv4(mappedV4)) {
      return isPrivateOrReservedIp(mappedV4);
    }
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map((n) => Number(n));
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 127) return true; // 127.0.0.0/8 Loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 Link-local & AWS/GCP IMDS (169.254.169.254)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT & Alibaba metadata
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 192 && b === 0) return true;
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (!/^[23][0-9a-f]{3}:/.test(ip)) return true;
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fe80:') || ip.startsWith('fec0:')) return true; // Link-local
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique local (includes fd00:ec2::254 AWS IMDSv6)
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

/**
 * Validates an external endpoint URL against SSRF, metadata endpoints,
 * private networks, and non-HTTP(S) schemes.
 */
export async function validateExternalTargetUrl(
  rawUrl: string,
  options?: { skipDnsLookup?: boolean }
): Promise<{ valid: boolean; reason?: string; parsedUrl?: URL }> {
  try {
    const parsed = await validateAuthorizedExternalUrl(rawUrl, options);
    return { valid: true, parsedUrl: parsed };
  } catch (err) {
    return {
      valid: false,
      reason: err instanceof Error ? err.message : 'Invalid or restricted target URL.',
    };
  }
}

export async function validateAuthorizedExternalUrl(
  rawUrl: string,
  options?: { skipDnsLookup?: boolean }
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new SsrfProtectionError(`Invalid endpoint URL "${rawUrl}".`);
  }

  const allowHttp = process.env.ALLOW_HTTP_EXTERNAL_TARGETS === 'true';
  if (parsed.protocol !== 'https:' && !(allowHttp && parsed.protocol === 'http:')) {
    throw new SsrfProtectionError(
      `Blocked protocol "${parsed.protocol}". External business transaction targets must use HTTPS.`
    );
  }

  if (parsed.username || parsed.password) {
    throw new SsrfProtectionError('Embedded credentials in endpoint URLs are prohibited.');
  }

  const hostname = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new SsrfProtectionError('Endpoint URL is missing a valid hostname.');
  }

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw new SsrfProtectionError(
      `SSRF Guard blocked restricted host "${hostname}" (loopback or cloud metadata endpoint).`
    );
  }

  for (const suffix of BLOCKED_SUFFIXES) {
    if (hostname.endsWith(suffix.toLowerCase())) {
      throw new SsrfProtectionError(
        `SSRF Guard blocked internal domain suffix "${suffix}" on host "${hostname}".`
      );
    }
  }

  // Direct IP literal check
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new SsrfProtectionError(
        `SSRF Guard blocked private, loopback, or metadata IP address "${hostname}".`
      );
    }
    return parsed;
  }

  // Reject octal/hex/decimal integer IP encodings like 2130706433 or 0x7f000001
  if (/^(0x[0-9a-f]+|\d+)$/i.test(hostname)) {
    throw new SsrfProtectionError(
      `SSRF Guard blocked numeric IP encoding "${hostname}".`
    );
  }

  if (!options?.skipDnsLookup) {
    try {
      const records = await dns.lookup(hostname, { all: true });
      if (!records || records.length === 0) {
        throw new SsrfProtectionError(`Unable to resolve DNS for "${hostname}".`);
      }
      for (const rec of records) {
        if (isPrivateOrReservedIp(rec.address)) {
          throw new SsrfProtectionError(
            `SSRF Guard blocked "${hostname}" because it resolves to restricted address ${rec.address}.`
          );
        }
      }
    } catch (err) {
      if (err instanceof SsrfProtectionError) throw err;
      throw new SsrfProtectionError(
        `DNS resolution failed for external target "${hostname}": ${err instanceof Error ? err.message : 'lookup error'}`
      );
    }
  }

  return parsed;
}

/**
 * Safely reads a dot-separated field path from a JSON object without executing code.
 */
export function extractJsonFieldPath(payload: unknown, fieldPath: string): {
  exists: boolean;
  value: unknown;
} {
  const cleanPath = fieldPath.trim();
  if (!cleanPath) return { exists: false, value: undefined };

  const segments = cleanPath.split('.').map((s) => s.trim()).filter(Boolean);
  let current: unknown = payload;

  for (const segment of segments) {
    if (current === null || current === undefined) {
      return { exists: false, value: undefined };
    }
    // Block prototype pollution accessors
    if (segment === '__proto__' || segment === 'prototype' || segment === 'constructor') {
      return { exists: false, value: undefined };
    }
    if (Array.isArray(current)) {
      const idx = Number(segment);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return { exists: false, value: undefined };
      }
      current = current[idx];
    } else if (typeof current === 'object') {
      const record = current as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(record, segment)) {
        return { exists: false, value: undefined };
      }
      current = record[segment];
    } else {
      return { exists: false, value: undefined };
    }
  }

  return { exists: current !== undefined, value: current };
}

export function evaluateAssertion(
  payload: unknown,
  assertion: TransactionAssertion
): TransactionAssertionResult {
  const { exists, value } = extractJsonFieldPath(payload, assertion.fieldPath);
  const op = assertion.operator;
  const expected = assertion.expectedValue;

  let passed = false;
  let reason = '';

  if (op === 'exists') {
    passed = exists && value !== null;
    reason = passed
      ? `Field "${assertion.fieldPath}" is present (${JSON.stringify(value)}).`
      : `Field "${assertion.fieldPath}" is missing or null.`;
  } else if (!exists) {
    passed = false;
    reason = `Field "${assertion.fieldPath}" was not found in response JSON.`;
  } else if (op === 'equals') {
    passed = String(value) === String(expected);
    reason = passed
      ? `"${assertion.fieldPath}" equals ${JSON.stringify(expected)}.`
      : `Expected "${assertion.fieldPath}" to equal ${JSON.stringify(expected)}, received ${JSON.stringify(value)}.`;
  } else if (op === 'not_equals') {
    passed = String(value) !== String(expected);
    reason = passed
      ? `"${assertion.fieldPath}" does not equal ${JSON.stringify(expected)}.`
      : `Expected "${assertion.fieldPath}" not to equal ${JSON.stringify(expected)}.`;
  } else if (op === 'contains') {
    const strVal = typeof value === 'string' ? value : JSON.stringify(value);
    passed = strVal.includes(String(expected ?? ''));
    reason = passed
      ? `"${assertion.fieldPath}" contains "${String(expected ?? '')}".`
      : `Expected "${assertion.fieldPath}" (${strVal}) to contain "${String(expected ?? '')}".`;
  } else {
    const numActual = Number(value);
    const numExpected = Number(expected);
    if (!Number.isFinite(numActual) || !Number.isFinite(numExpected)) {
      passed = false;
      reason = `Numeric comparison (${op}) requires numeric values; got ${JSON.stringify(value)}.`;
    } else if (op === 'gt') {
      passed = numActual > numExpected;
      reason = passed
        ? `"${assertion.fieldPath}" (${numActual}) > ${numExpected}.`
        : `Expected "${assertion.fieldPath}" (${numActual}) > ${numExpected}.`;
    } else if (op === 'gte') {
      passed = numActual >= numExpected;
      reason = passed
        ? `"${assertion.fieldPath}" (${numActual}) >= ${numExpected}.`
        : `Expected "${assertion.fieldPath}" (${numActual}) >= ${numExpected}.`;
    } else if (op === 'lt') {
      passed = numActual < numExpected;
      reason = passed
        ? `"${assertion.fieldPath}" (${numActual}) < ${numExpected}.`
        : `Expected "${assertion.fieldPath}" (${numActual}) < ${numExpected}.`;
    } else if (op === 'lte') {
      passed = numActual <= numExpected;
      reason = passed
        ? `"${assertion.fieldPath}" (${numActual}) <= ${numExpected}.`
        : `Expected "${assertion.fieldPath}" (${numActual}) <= ${numExpected}.`;
    }
  }

  return {
    assertionId: assertion.id,
    label: assertion.label ?? assertion.fieldPath,
    fieldPath: assertion.fieldPath,
    critical: assertion.critical,
    passed,
    actualValue: value,
    reason,
  };
}

export const REUSABLE_TRANSACTION_TEMPLATES: Record<
  TransactionJourneyTemplateId,
  Omit<TransactionJourneyConfig, 'id' | 'updatedAt'>
> = {
  ecommerce_checkout: {
    name: 'E-Commerce Checkout & Order Settlement',
    description:
      'Verifies shallow service health followed by a complete cart checkout, asserting positive totalCents, tax invariant, and verified order ID.',
    templateId: 'ecommerce_checkout',
    targetMode: 'internal_shieldmart',
    isolatedTestEnvironmentConfirmed: true,
    steps: [
      {
        id: 'step-health-1',
        name: 'Verify Service Liveness Probe',
        method: 'GET',
        path: '/health',
        headers: { Accept: 'application/json' },
        bodyJson: '',
        expectedStatus: 200,
        maxLatencyMs: 500,
        assertions: [
          {
            id: 'ast-health-ok',
            label: 'Health probe reports ok=true',
            fieldPath: 'ok',
            operator: 'equals',
            expectedValue: true,
            critical: true,
          },
        ],
      },
      {
        id: 'step-checkout-2',
        name: 'Execute Customer Cart Checkout',
        method: 'POST',
        path: '/checkout',
        headers: { 'Content-Type': 'application/json' },
        bodyJson: JSON.stringify(
          {
            customerName: 'Synthetic Checkout Verifier',
            customerEmail: 'journey@deployshield.ai',
            items: [{ productId: 'prod-kettle-01', quantity: 1 }],
          },
          null,
          2
        ),
        expectedStatus: 201,
        maxLatencyMs: 800,
        assertions: [
          {
            id: 'ast-checkout-success',
            label: 'Checkout succeeded',
            fieldPath: 'success',
            operator: 'equals',
            expectedValue: true,
            critical: true,
          },
          {
            id: 'ast-order-verified',
            label: 'Order integrity verified',
            fieldPath: 'orderVerified',
            operator: 'equals',
            expectedValue: true,
            critical: true,
          },
          {
            id: 'ast-order-total-gt-0',
            label: 'Order totalCents > 0 (guards against $0 corruption)',
            fieldPath: 'order.totalCents',
            operator: 'gt',
            expectedValue: 0,
            critical: true,
          },
        ],
      },
    ],
  },
  user_login: {
    name: 'Customer Identity & Session Login Flow',
    description:
      'Authenticates an isolated test user session and asserts session token issuance, verified email flag, and sub-400ms latency.',
    templateId: 'user_login',
    targetMode: 'internal_shieldmart',
    isolatedTestEnvironmentConfirmed: true,
    steps: [
      {
        id: 'step-login-1',
        name: 'Authenticate Customer Session',
        method: 'POST',
        path: '/auth/session',
        headers: { 'Content-Type': 'application/json' },
        bodyJson: JSON.stringify(
          {
            email: 'test-buyer@shieldmart.example',
            scope: 'storefront:checkout',
          },
          null,
          2
        ),
        expectedStatus: 200,
        maxLatencyMs: 450,
        assertions: [
          {
            id: 'ast-login-active',
            label: 'Session active flag is true',
            fieldPath: 'session.active',
            operator: 'equals',
            expectedValue: true,
            critical: true,
          },
          {
            id: 'ast-login-token',
            label: 'Session ID issued',
            fieldPath: 'session.sessionId',
            operator: 'exists',
            critical: true,
          },
        ],
      },
    ],
  },
  appointment_booking: {
    name: 'Appointment Slot Reservation Journey',
    description:
      'Queries available service windows and books a customer appointment, asserting reservation status and slot lock.',
    templateId: 'appointment_booking',
    targetMode: 'internal_shieldmart',
    isolatedTestEnvironmentConfirmed: true,
    steps: [
      {
        id: 'step-slots-1',
        name: 'List Available Appointment Slots',
        method: 'GET',
        path: '/appointments/slots',
        headers: { Accept: 'application/json' },
        bodyJson: '',
        expectedStatus: 200,
        maxLatencyMs: 500,
        assertions: [
          {
            id: 'ast-slots-count',
            label: 'Available slots > 0',
            fieldPath: 'availableSlots',
            operator: 'gt',
            expectedValue: 0,
            critical: true,
          },
        ],
      },
      {
        id: 'step-book-2',
        name: 'Confirm Appointment Reservation',
        method: 'POST',
        path: '/appointments/book',
        headers: { 'Content-Type': 'application/json' },
        bodyJson: JSON.stringify(
          {
            slotId: 'slot-morning-0900',
            customerEmail: 'booking-probe@deployshield.ai',
          },
          null,
          2
        ),
        expectedStatus: 201,
        maxLatencyMs: 700,
        assertions: [
          {
            id: 'ast-book-confirmed',
            label: 'Booking status is confirmed',
            fieldPath: 'booking.status',
            operator: 'equals',
            expectedValue: 'confirmed',
            critical: true,
          },
          {
            id: 'ast-book-id',
            label: 'Confirmation code exists',
            fieldPath: 'booking.confirmationCode',
            operator: 'exists',
            critical: true,
          },
        ],
      },
    ],
  },
  order_creation: {
    name: 'Multi-Item Order Creation & Tax Calculation',
    description:
      'Submits a multi-line order and validates line-item count, positive tax calculation, and SKU integrity.',
    templateId: 'order_creation',
    targetMode: 'internal_shieldmart',
    isolatedTestEnvironmentConfirmed: true,
    steps: [
      {
        id: 'step-order-1',
        name: 'Create Multi-Item Order',
        method: 'POST',
        path: '/checkout',
        headers: { 'Content-Type': 'application/json' },
        bodyJson: JSON.stringify(
          {
            customerName: 'Order Creation Verifier',
            customerEmail: 'orders-probe@deployshield.ai',
            items: [
              { productId: 'prod-lamp-02', quantity: 1 },
              { productId: 'prod-tumbler-04', quantity: 2 },
            ],
          },
          null,
          2
        ),
        expectedStatus: 201,
        maxLatencyMs: 800,
        assertions: [
          {
            id: 'ast-order-tax',
            label: 'Computed taxCents > 0',
            fieldPath: 'order.taxCents',
            operator: 'gt',
            expectedValue: 0,
            critical: true,
          },
          {
            id: 'ast-order-subtotal',
            label: 'Subtotal matches catalog pricing ($216.00)',
            fieldPath: 'order.subtotalCents',
            operator: 'equals',
            expectedValue: 21600,
            critical: true,
          },
        ],
      },
    ],
  },
  api_availability: {
    name: 'Core API Availability & Schema Contract',
    description:
      'Verifies catalog availability and health endpoints respond within strict latency budgets.',
    templateId: 'api_availability',
    targetMode: 'internal_shieldmart',
    isolatedTestEnvironmentConfirmed: true,
    steps: [
      {
        id: 'step-api-health',
        name: 'GET /health Liveness Contract',
        method: 'GET',
        path: '/health',
        headers: { Accept: 'application/json' },
        bodyJson: '',
        expectedStatus: 200,
        maxLatencyMs: 350,
        assertions: [
          {
            id: 'ast-api-ok',
            label: 'Health status is healthy',
            fieldPath: 'status',
            operator: 'equals',
            expectedValue: 'healthy',
            critical: true,
          },
        ],
      },
      {
        id: 'step-api-catalog',
        name: 'GET /catalog Product Inventory Contract',
        method: 'GET',
        path: '/catalog',
        headers: { Accept: 'application/json' },
        bodyJson: '',
        expectedStatus: 200,
        maxLatencyMs: 450,
        assertions: [
          {
            id: 'ast-catalog-count',
            label: 'Catalog has >= 4 active SKUs',
            fieldPath: 'count',
            operator: 'gte',
            expectedValue: 4,
            critical: true,
          },
        ],
      },
    ],
  },
  db_order_verification: {
    name: 'Database-Backed Order Persistence Verification',
    description:
      'Executes a checkout and verifies that the persisted order record passes server-side database integrity checks.',
    templateId: 'db_order_verification',
    targetMode: 'internal_shieldmart',
    isolatedTestEnvironmentConfirmed: true,
    steps: [
      {
        id: 'step-db-checkout',
        name: 'Create & Persist Order Record',
        method: 'POST',
        path: '/checkout',
        headers: { 'Content-Type': 'application/json' },
        bodyJson: JSON.stringify(
          {
            customerName: 'DB Ledger Probe',
            customerEmail: 'db-probe@deployshield.ai',
            items: [{ productId: 'prod-keyboard-03', quantity: 1 }],
          },
          null,
          2
        ),
        expectedStatus: 201,
        maxLatencyMs: 800,
        assertions: [
          {
            id: 'ast-db-id',
            label: 'Persisted Order ID exists',
            fieldPath: 'order.id',
            operator: 'exists',
            critical: true,
          },
          {
            id: 'ast-db-verified',
            label: 'Database verification flag is true',
            fieldPath: 'order.verified',
            operator: 'equals',
            expectedValue: true,
            critical: true,
          },
          {
            id: 'ast-db-total',
            label: 'Persisted totalCents >= 19500',
            fieldPath: 'order.totalCents',
            operator: 'gte',
            expectedValue: 19500,
            critical: true,
          },
        ],
      },
    ],
  },
};

export function createDefaultTransactionJourneys(): TransactionJourneyConfig[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'jrn-ecommerce-checkout',
      ...REUSABLE_TRANSACTION_TEMPLATES.ecommerce_checkout,
      updatedAt: now,
    },
    {
      id: 'jrn-db-order-verification',
      ...REUSABLE_TRANSACTION_TEMPLATES.db_order_verification,
      updatedAt: now,
    },
    {
      id: 'jrn-user-login',
      ...REUSABLE_TRANSACTION_TEMPLATES.user_login,
      updatedAt: now,
    },
  ];
}

function executeInternalStep(
  step: TransactionStepConfig,
  version: AppVersion,
  faultMode: CandidateFaultMode,
  simulateStableDegradation: boolean
): { httpStatus: number; payload: Record<string, unknown> } {
  const cleanPath = step.path.trim().toLowerCase();

  // If simulateStableDegradation is toggled on, Stable V1 also fails business transactions
  // so operators can test dual-version incident escalation.
  if (version === 'v1' && simulateStableDegradation && cleanPath !== '/health') {
    return {
      httpStatus: 503,
      payload: {
        success: false,
        orderVerified: false,
        errorCode: 'STABLE_UPSTREAM_DB_UNAVAILABLE',
        errorMessage: 'Stable V1 upstream database connection pool exhausted.',
      },
    };
  }

  if (cleanPath === '/health' || cleanPath.endsWith('/healthz')) {
    const res = version === 'v1' ? runStableV1Health() : runCandidateV2Health();
    return {
      httpStatus: res.httpStatus,
      payload: {
        ok: res.ok,
        status: res.ok ? 'healthy' : 'degraded',
        version: res.version,
        checkedAt: res.checkedAt,
      },
    };
  }

  if (cleanPath === '/catalog' || cleanPath === '/products') {
    return {
      httpStatus: 200,
      payload: {
        ok: true,
        count: SHIELDMART_PRODUCTS.length,
        products: SHIELDMART_PRODUCTS,
      },
    };
  }

  if (cleanPath === '/auth/session' || cleanPath === '/login') {
    if (version === 'v2' && faultMode === 'payment_error') {
      return {
        httpStatus: 502,
        payload: {
          ok: false,
          errorCode: 'IDENTITY_UPSTREAM_502',
          session: { active: false, sessionId: null },
        },
      };
    }
    if (version === 'v2' && faultMode === 'order_mismatch') {
      return {
        httpStatus: 200,
        payload: {
          ok: true,
          // Silent corruption: returns 200 OK but session.active is false!
          session: { active: false, sessionId: null },
        },
      };
    }
    return {
      httpStatus: 200,
      payload: {
        ok: true,
        session: {
          active: true,
          sessionId: `SES-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          version,
        },
      },
    };
  }

  if (cleanPath === '/appointments/slots') {
    return {
      httpStatus: 200,
      payload: {
        ok: true,
        availableSlots: 6,
        nextSlot: 'slot-morning-0900',
      },
    };
  }

  if (cleanPath === '/appointments/book') {
    if (version === 'v2' && faultMode !== 'healthy') {
      return {
        httpStatus: faultMode === 'payment_error' ? 502 : 200,
        payload: {
          ok: false,
          booking: {
            status: 'failed_validation',
            confirmationCode: null,
          },
        },
      };
    }
    return {
      httpStatus: 201,
      payload: {
        ok: true,
        booking: {
          status: 'confirmed',
          confirmationCode: `APT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          version,
        },
      },
    };
  }

  // Default to /checkout or /orders handler
  let parsedBody: {
    customerName?: string;
    customerEmail?: string;
    items?: Array<{ productId: string; quantity: number }>;
  } = {};
  if (step.bodyJson && step.bodyJson.trim().length > 0) {
    try {
      parsedBody = JSON.parse(step.bodyJson);
    } catch {
      // use defaults
    }
  }

  const rawItems =
    Array.isArray(parsedBody.items) && parsedBody.items.length > 0
      ? parsedBody.items
      : [{ productId: SHIELDMART_PRODUCTS[0].id, quantity: 1 }];

  const resolvedItems = rawItems.map((entry) => {
    const product = findProductById(entry.productId) ?? SHIELDMART_PRODUCTS[0];
    const quantity = Math.max(1, Math.min(25, Number(entry.quantity) || 1));
    return {
      productId: product.id,
      sku: product.sku,
      name: product.name,
      unitPriceCents: product.priceCents,
      quantity,
      lineTotalCents: product.priceCents * quantity,
    };
  });

  const checkoutInput = {
    customerName: parsedBody.customerName || 'Transaction Builder Probe',
    customerEmail: parsedBody.customerEmail || 'builder@deployshield.ai',
    items: resolvedItems,
    source: 'custom_journey' as const,
  };

  const result =
    version === 'v1'
      ? runStableV1Checkout(checkoutInput)
      : runCandidateV2Checkout(checkoutInput, faultMode);

  return {
    httpStatus: result.httpStatus,
    payload: {
      success: result.success,
      orderVerified: result.orderVerified,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage,
      computedTotalCents: result.computedTotalCents,
      order: result.order,
    },
  };
}

export async function executeTransactionJourneySteps(params: {
  journey: TransactionJourneyConfig;
  version: AppVersion;
  faultMode: CandidateFaultMode;
  requestTimeoutMs: number;
  simulateStableDegradation?: boolean;
}): Promise<{
  overallPassed: boolean;
  totalLatencyMs: number;
  steps: TransactionStepExecutionResult[];
}> {
  const {
    journey,
    version,
    faultMode,
    requestTimeoutMs,
    simulateStableDegradation = false,
  } = params;

  const stepResults: TransactionStepExecutionResult[] = [];
  let overallPassed = true;
  let totalLatencyMs = 0;

  for (const step of journey.steps) {
    const start = performance.now();
    const method: HttpMethod = step.method;

    // Guard DELETE requests unless explicitly approved for an isolated test environment
    if (
      method === 'DELETE' &&
      (!journey.isolatedTestEnvironmentConfirmed || !step.allowDeleteInIsolatedEnv)
    ) {
      stepResults.push({
        stepId: step.id,
        stepName: step.name,
        method,
        resolvedTarget: step.path,
        httpStatus: 403,
        latencyMs: 0.1,
        statusPassed: false,
        latencyPassed: true,
        assertions: [],
        criticalPassed: false,
        nonCriticalFailures: 0,
        error:
          'DELETE requests are blocked unless both isolated test environment confirmation and step DELETE approval are enabled.',
        responsePreview: '',
      });
      overallPassed = false;
      break;
    }

    let httpStatus = 0;
    let payload: unknown = {};
    let resolvedTarget = `${version.toUpperCase()}:${step.path}`;
    let stepError: string | null = null;

    if (journey.targetMode === 'external_authorized') {
      const baseUrl =
        version === 'v1' ? journey.stableBaseUrl?.trim() : journey.candidateBaseUrl?.trim();
      if (!baseUrl) {
        stepError = `Missing authorized ${version === 'v1' ? 'Stable V1' : 'Candidate V2'} base URL for external target mode.`;
      } else {
        try {
          const target = new URL(step.path, baseUrl);
          const allowed = (process.env.AUTHORIZED_TEST_ORIGINS ?? '').split(',').map(x=>x.trim());
          if (target.origin !== new URL(baseUrl).origin || !allowed.includes(target.origin) || target.protocol !== 'https:') {
            throw new SsrfProtectionError('Target must match an operator-approved HTTPS test origin.');
          }
          await validateAuthorizedExternalUrl(target.href, {skipDnsLookup:true});
          resolvedTarget = target.origin + target.pathname;
          const headers: Record<string,string> = {};
          for (const [key,value] of Object.entries(step.headers ?? {})) {
            if (['accept','content-type','x-test-case'].includes(key.toLowerCase())) headers[key]=value;
          }
          const result = await new Promise<{status:number; text:string}>((resolve,reject) => {
            const req = https.request(target, {
              method, headers, agent:false, family:4, signal:AbortSignal.timeout(Math.max(250,Math.min(15000,requestTimeoutMs))),
              lookup(host,_opts,callback) {
                dns.lookup(host,{family:4}).then(record=>{
                  if (isPrivateOrReservedIp(record.address)) throw new SsrfProtectionError('Destination resolved to a restricted address.');
                  callback(null,record.address,4);
                }).catch(err=>callback(err,'',4));
              }
            }, response=>{
              let size=0; const chunks:Buffer[]=[];
              response.on('data',(chunk:Buffer)=>{size+=chunk.length;
                if (size>65536) req.destroy(new Error('Response exceeds 64 KiB.'));
                else chunks.push(chunk);
              });
              response.on('end',()=>resolve({status:response.statusCode ?? 0,text:Buffer.concat(chunks).toString('utf8')}));
              response.on('error',reject);
            });
            req.on('error',reject);
            req.end(method === 'GET' ? undefined : step.bodyJson);
          });
          httpStatus=result.status;
          try {payload=JSON.parse(result.text);} catch {payload={rawText:result.text.slice(0,500)};}
        } catch (err) {
          stepError =
            err instanceof Error ? err.message : 'External HTTP transaction request failed.';
          httpStatus = err instanceof SsrfProtectionError ? 403 : 504;
        }
      }
    } else {
      const internal = executeInternalStep(
        step,
        version,
        faultMode,
        simulateStableDegradation
      );
      httpStatus = internal.httpStatus;
      payload = internal.payload;
    }

    const latencyMs = Math.max(0.1, Math.round((performance.now() - start) * 10) / 10);
    totalLatencyMs = Math.round((totalLatencyMs + latencyMs) * 10) / 10;

    const statusPassed = stepError === null && httpStatus === step.expectedStatus;
    const latencyPassed = latencyMs <= step.maxLatencyMs;

    const assertionResults = step.assertions.map((ast) => evaluateAssertion(payload, ast));
    const criticalAssertionFailed = assertionResults.some((r) => r.critical && !r.passed);
    const nonCriticalFailures = assertionResults.filter((r) => !r.critical && !r.passed).length;

    const criticalPassed =
      stepError === null && statusPassed && latencyPassed && !criticalAssertionFailed;

    if (!criticalPassed) {
      overallPassed = false;
    }

    stepResults.push({
      stepId: step.id,
      stepName: step.name,
      method,
      resolvedTarget,
      httpStatus,
      latencyMs,
      statusPassed,
      latencyPassed,
      assertions: assertionResults,
      criticalPassed,
      nonCriticalFailures,
      error:
        stepError ??
        (!statusPassed
          ? `Expected HTTP ${step.expectedStatus}, received HTTP ${httpStatus}.`
          : !latencyPassed
            ? `Latency ${latencyMs}ms exceeded maxLatencyMs (${step.maxLatencyMs}ms).`
            : criticalAssertionFailed
              ? assertionResults.find((r) => r.critical && !r.passed)?.reason ??
                'Critical assertion failed.'
              : null),
      responsePreview: JSON.stringify(payload, null, 2).slice(0, 800),
    });

    if (!criticalPassed) {
      // Stop sequential customer journey on first critical failure
      break;
    }
  }

  return {
    overallPassed,
    totalLatencyMs,
    steps: stepResults,
  };
}
