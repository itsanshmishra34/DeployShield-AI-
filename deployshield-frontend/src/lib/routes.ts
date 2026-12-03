import type {AppPageId} from '../types';
const privatePages = ["overview", "projects", "repository-explorer", "releases", "approvals", "transaction-builder", "lab", "resilience-lab", "traffic", "log-explorer", "slo-management", "incidents", "ai-diagnosis", "business-impact", "security-center", "policies", "architecture-explorer", "aws-explorer", "integrations", "notifications", "audit-logs", "team", "workspace-settings", "account-settings", "shieldmart", "pipeline-builder", "api-testing", "dependency-health", "release-comparison"] as AppPageId[];
export function appPage(path: string): AppPageId | undefined {
  if (path === '/app' || path === '/dashboard') return 'overview';
  return privatePages.find(page => path === '/app/' + page || path === '/' + page);
}
