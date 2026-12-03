import crypto from 'node:crypto';
import type {
  AppVersion,
  CandidateFaultMode,
  OrderItem,
  OrderRecord,
  RequestSource,
} from '../src/types.ts';

export interface VersionHealthResult {
  version: AppVersion;
  httpStatus: number;
  ok: boolean;
  service: string;
  checkedAt: string;
}

export interface VersionCheckoutPayload {
  customerName: string;
  customerEmail: string;
  items: OrderItem[];
  source: RequestSource;
}

export interface VersionCheckoutResult {
  version: AppVersion;
  httpStatus: number;
  success: boolean;
  order: OrderRecord | null;
  orderVerified: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  computedTotalCents: number;
}

const TAX_RATE = 0.08;

export function calculateExpectedTotals(items: OrderItem[]): {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
} {
  const subtotalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
  const taxCents = Math.round(subtotalCents * TAX_RATE);
  const totalCents = subtotalCents + taxCents;
  return { subtotalCents, taxCents, totalCents };
}

export function verifyOrderIntegrity(
  order: OrderRecord,
  expectedItems: OrderItem[]
): { valid: boolean; reason?: string } {
  if (!order.id || order.items.length !== expectedItems.length) {
    return { valid: false, reason: 'Order line item count does not match cart.' };
  }
  const expected = calculateExpectedTotals(expectedItems);
  if (
    order.subtotalCents !== expected.subtotalCents ||
    order.taxCents !== expected.taxCents ||
    order.totalCents !== expected.totalCents
  ) {
    return {
      valid: false,
      reason: `Order total mismatch: expected ${expected.totalCents} cents, received ${order.totalCents} cents.`,
    };
  }
  if (order.totalCents <= 0) {
    return { valid: false, reason: 'Order total must be greater than zero.' };
  }
  return { valid: true };
}

function generateOrderId(version: AppVersion): string {
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ORD-${version.toUpperCase()}-${randomPart}`;
}

/**
 * Executable Backend Application — Stable V1
 * Both health check and checkout transactions succeed reliably with verified totals.
 */
export function runStableV1Health(): VersionHealthResult {
  return {
    version: 'v1',
    httpStatus: 200,
    ok: true,
    service: 'shieldmart-checkout-v1',
    checkedAt: new Date().toISOString(),
  };
}

export function runStableV1Checkout(
  payload: VersionCheckoutPayload
): VersionCheckoutResult {
  const now = new Date().toISOString();
  const totals = calculateExpectedTotals(payload.items);

  const order: OrderRecord = {
    id: generateOrderId('v1'),
    createdAt: now,
    customerName: payload.customerName,
    customerEmail: payload.customerEmail,
    items: payload.items,
    subtotalCents: totals.subtotalCents,
    taxCents: totals.taxCents,
    totalCents: totals.totalCents,
    servedByVersion: 'v1',
    verified: true,
    verifiedAt: now,
    source: payload.source,
  };

  const verification = verifyOrderIntegrity(order, payload.items);

  return {
    version: 'v1',
    httpStatus: verification.valid ? 201 : 500,
    success: verification.valid,
    order: verification.valid ? order : null,
    orderVerified: verification.valid,
    errorCode: verification.valid ? null : 'ORDER_VERIFICATION_FAILED',
    errorMessage: verification.valid ? null : verification.reason ?? 'Verification failed.',
    computedTotalCents: totals.totalCents,
  };
}

/**
 * Executable Backend Application — Candidate V2
 * Health check ALWAYS succeeds (200 OK), demonstrating why shallow liveness probes
 * miss broken business transactions. Checkout behavior follows candidateFaultMode.
 */
export function runCandidateV2Health(): VersionHealthResult {
  return {
    version: 'v2',
    httpStatus: 200,
    ok: true,
    service: 'shieldmart-checkout-v2',
    checkedAt: new Date().toISOString(),
  };
}

export function runCandidateV2Checkout(
  payload: VersionCheckoutPayload,
  faultMode: CandidateFaultMode
): VersionCheckoutResult {
  const now = new Date().toISOString();
  const totals = calculateExpectedTotals(payload.items);

  if (faultMode === 'payment_error') {
    return {
      version: 'v2',
      httpStatus: 502,
      success: false,
      order: null,
      orderVerified: false,
      errorCode: 'PAYMENT_GATEWAY_REJECTED',
      errorMessage:
        'Candidate V2 checkout service returned 502: malformed payment settlement payload rejected by processor.',
      computedTotalCents: totals.totalCents,
    };
  }

  if (faultMode === 'order_mismatch') {
    // Silent business logic bug: V2 drops subtotal/tax calculation to 0 while attempting to issue an order.
    const corruptedOrder: OrderRecord = {
      id: generateOrderId('v2'),
      createdAt: now,
      customerName: payload.customerName,
      customerEmail: payload.customerEmail,
      items: payload.items,
      subtotalCents: totals.subtotalCents,
      taxCents: 0,
      totalCents: 0,
      servedByVersion: 'v2',
      verified: false,
      verifiedAt: now,
      source: payload.source,
    };

    const verification = verifyOrderIntegrity(corruptedOrder, payload.items);
    return {
      version: 'v2',
      httpStatus: 500,
      success: false,
      order: null,
      orderVerified: verification.valid,
      errorCode: 'ORDER_VERIFICATION_FAILED',
      errorMessage:
        verification.reason ??
        'Candidate V2 produced an unverified order with corrupted settlement total.',
      computedTotalCents: totals.totalCents,
    };
  }

  if (faultMode === 'missing_order') {
    return {version:'v2',httpStatus:200,success:true,order:null,orderVerified:false,
      computedTotalCents:totals.totalCents,errorCode:null,errorMessage:null};
  }

  // Healthy candidate mode — checkout succeeds and passes verification
  const order: OrderRecord = {
    id: generateOrderId('v2'),
    createdAt: now,
    customerName: payload.customerName,
    customerEmail: payload.customerEmail,
    items: payload.items,
    subtotalCents: totals.subtotalCents,
    taxCents: totals.taxCents,
    totalCents: totals.totalCents,
    servedByVersion: 'v2',
    verified: true,
    verifiedAt: now,
    source: payload.source,
  };

  const verification = verifyOrderIntegrity(order, payload.items);

  return {
    version: 'v2',
    httpStatus: verification.valid ? 201 : 500,
    success: verification.valid,
    order: verification.valid ? order : null,
    orderVerified: verification.valid,
    errorCode: verification.valid ? null : 'ORDER_VERIFICATION_FAILED',
    errorMessage: verification.valid ? null : verification.reason ?? 'Verification failed.',
    computedTotalCents: totals.totalCents,
  };
}
