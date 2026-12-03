import { ReleaseProtectionEngine } from './engine.ts';

const MAX_ACTIVE_ENGINES = 200;

/**
 * Maintains isolated ReleaseProtectionEngine instances keyed by (workspaceId, projectId).
 * Guarantees strict tenant & project isolation: incidents, metrics, policies, traffic splits,
 * and ShieldMart orders never leak across workspaces or projects.
 */
export class WorkspaceEngineRegistry {
  private readonly engines = new Map<string, ReleaseProtectionEngine>();

  private makeKey(workspaceId: string, projectId: string): string {
    return `${workspaceId}::${projectId}`;
  }

  public getEngine(workspaceId: string, projectId: string): ReleaseProtectionEngine {
    const key = this.makeKey(workspaceId, projectId);
    const existing = this.engines.get(key);
    if (existing) {
      // Refresh LRU insertion order
      this.engines.delete(key);
      this.engines.set(key, existing);
      return existing;
    }

    if (this.engines.size >= MAX_ACTIVE_ENGINES) {
      const oldestKey = [...this.engines].find(([,engine]) => !['canary_active','verifying_recovery'].includes(engine.getState().phase))?.[0];
      if (!oldestKey) throw new Error('All release slots are active. Retry after a release finishes.');
      if (oldestKey) {
        const oldest = this.engines.get(oldestKey);
        oldest?.stopSyntheticMonitor();
        this.engines.delete(oldestKey);
      }
    }

    const created = new ReleaseProtectionEngine({ workspaceId, projectId });
    this.engines.set(key, created);
    return created;
  }

  public deleteProjectEngine(workspaceId: string, projectId: string): boolean {
    const key = this.makeKey(workspaceId, projectId);
    const existing = this.engines.get(key);
    if (!existing) return false;
    existing.stopSyntheticMonitor();
    this.engines.delete(key);
    return true;
  }

  public deleteWorkspaceEngines(workspaceId: string): number {
    const prefix = `${workspaceId}::`;
    let removed = 0;
    for (const [key, engine] of this.engines.entries()) {
      if (key.startsWith(prefix)) {
        engine.stopSyntheticMonitor();
        this.engines.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  public stopAllSyntheticMonitors(): void {
    for (const engine of this.engines.values()) {
      engine.stopSyntheticMonitor();
    }
  }

  public getAggregatedPrometheusSummary() {
    let totalRequests = 0;
    let totalRollbacks = 0;
    let totalVerifiedOrders = 0;
    let activeEngines = 0;

    for (const engine of this.engines.values()) {
      const s = engine.getState();
      totalRequests += s.totals.totalRequests;
      totalRollbacks += s.totals.totalRollbacks;
      totalVerifiedOrders += s.totals.totalVerifiedOrders;
      activeEngines += 1;
    }

    return {
      activeEngines,
      totalRequests,
      totalRollbacks,
      totalVerifiedOrders,
    };
  }
}

export const workspaceEngineRegistry = new WorkspaceEngineRegistry();
