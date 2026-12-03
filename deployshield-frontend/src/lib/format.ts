import type { CandidateFaultMode, EnginePhase, RequestSource } from '../types';

export function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(cents / 100);
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  return `${Math.round(ms)} ms`;
}

export function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Not recorded';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatFullDateTime(iso: string | null): string {
  if (!iso) return 'Not recorded';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatPhaseLabel(phase: EnginePhase): string {
  switch (phase) {
    case 'stable_only':
      return 'Stable V1 Only';
    case 'canary_active':
      return 'Canary Active';
    case 'verifying_recovery':
      return 'Verifying Recovery';
    case 'recovered':
      return 'Recovery Verified';
    case 'incident_escalated':
      return 'Incident Escalated';
  }
}

export function formatFaultModeLabel(mode: CandidateFaultMode): string {
  switch (mode) {
    case 'payment_error':
      return 'Payment Gateway 502 Failure';
    case 'missing_order': return 'Checkout returned without an order';
    case 'order_mismatch':
      return 'Silent Order Total Corruption';
    case 'healthy':
      return 'Healthy Checkout';
  }
}

export function formatSourceLabel(source: RequestSource): string {
  switch (source) {
    case 'shieldmart':
      return 'ShieldMart';
    case 'transaction_lab':
      return 'Transaction Lab';
    case 'control_check':
      return 'Stable Control Check';
    case 'recovery_probe':
      return 'Recovery Verification';
    case 'synthetic_canary':
      return 'Synthetic Canary Probe';
    case 'custom_journey':
      return 'Customer Journey Builder';
    case 'resilience_lab':
      return 'Controlled Resilience Lab';
    default:
      return 'Telemetry Probe';
  }
}
