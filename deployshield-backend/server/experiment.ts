import { ReleaseProtectionEngine } from './engine.ts';
import { InMemoryPersistenceAdapter } from './storage.ts';

export function runExperiment() {
  // Fixed assignment draws give each arm the same ten customer slots per block.
  // A reverted candidate receives no further requests. Diagnostic probes are excluded.
  const arms = [false, true].map(protectedRelease => {
    let slot = 0;
    const draw = () => ((slot++ % 10) + 0.5) / 10;
    const engine = new ReleaseProtectionEngine(undefined, draw, new InMemoryPersistenceAdapter());
    engine.updatePolicy({autoRollbackEnabled: protectedRelease, syntheticMonitoringEnabled: false, autoPromoteEnabled: false});
    engine.deployCandidate('payment_error');
    const startedAt = new Date().toISOString();
    const requests = Array.from({length: 100}, () => {
      const {request} = engine.executeCheckout({targetVersion: 'auto', source: 'shieldmart'});
      return {id:request.id, version:request.version, success:request.success, timestamp:request.timestamp};
    });
    const state = engine.getState();
    const incident = state.incidents[0];
    const failed = requests.filter(request => !request.success).length;
    return {protectedRelease, startedAt, total: requests.length, succeeded:requests.length-failed, failed,
      candidateExposure: requests.filter(request=>request.version === 'v2').length, phase:state.phase,
      detectedAt:incident?.detectedAt ?? null, rolledBackAt:incident?.rolledBackAt ?? null,
      recoveredAt:incident?.recoveryVerifiedAt ?? null, recoveryChecks:incident?.recoveryChecks.length ?? 0, requests};
  });
  return {methodology:'100 sequential routed checkouts per arm, one candidate slot per ten before rollback, identical cart and payment fault. Probe orders excluded from denominators. Timings are local wall-clock observations.', arms};
}
