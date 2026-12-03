import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IntegrationItem, IntegrationsReport } from '../src/types.ts';
import { getConfiguredGeminiModel, isGeminiConfigured } from './diagnosis.ts';
import {readWebConfig} from './webConfig.ts';
import { getRecentStructuredLogs } from './logger.ts';
import { persistenceAdapter } from './storage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = process.cwd();

let geminiLastVerifiedAt: string | null = null;
let geminiLastVerifyResult: 'verified' | 'failed' | 'untested' = 'untested';
let geminiLastError: string | null = null;

export function markGeminiVerification(
  result: 'verified' | 'failed',
  error?: string | null
): void {
  geminiLastVerifiedAt = new Date().toISOString();
  geminiLastVerifyResult = result;
  geminiLastError = error ?? null;
}

function fileExists(relPath: string): boolean {
  return fs.existsSync(path.join(ROOT_DIR, relPath));
}

function isRunningOnEcs(): boolean {
  return Boolean(
    process.env.ECS_CONTAINER_METADATA_URI_V4 ||
      process.env.ECS_CONTAINER_METADATA_URI
  );
}

export function getIntegrationsReport(): IntegrationsReport {
  const checkedAt = new Date().toISOString();
  const persistence = persistenceAdapter.getSnapshot();
  const geminiKeySet = isGeminiConfigured();
  const activeGeminiModel = getConfiguredGeminiModel();
  const config = readWebConfig();
  const onEcs = isRunningOnEcs();
  const logFormat =
    process.env.LOG_FORMAT === 'json' || process.env.NODE_ENV === 'production'
      ? 'json'
      : 'text';
  const cwLogGroup = process.env.CLOUDWATCH_LOG_GROUP?.trim() || null;
  const ecrRepo = process.env.ECR_REPOSITORY_URI?.trim() || null;
  const albDns = process.env.ALB_DNS_NAME?.trim() || null;
  const grafanaUrl = process.env.GRAFANA_URL?.trim() || null;

  const items: IntegrationItem[] = [
    // --- Connected Runtime & Identity Services ---
    {
      id: 'supabase-auth-postgres', name: 'Supabase Auth & PostgreSQL',category:'Identity & Persistence',
      status:config.url && config.publishableKey?'unverified':'not_configured',
      summary:'Verified sessions and workspace-scoped PostgreSQL records.',
      evidence: config.url?'Provider URL supplied. Verify account access with the local acceptance walkthrough.':'Missing provider URL.',
      requiredEnv:['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY'],artifactPaths:['server/identity.ts'],
      lastCheckedAt: checkedAt,
    },
    {
      id: 'core-engine',
      name: 'DeployShield Protection Engine',
      category: 'Runtime Core',
      status: 'connected',
      summary:
        'Workspace- and project-isolated Node.js + Express release protection engine with Stable V1, Candidate V2, synthetic canary monitor, and evidence-based promotion.',
      evidence: `Active in-process on port ${process.env.PORT || 3000} · Health endpoints /healthz and /readyz live · Supabase Auth & RBAC enforced on all protected routes.`,
      requiredEnv: [],
      artifactPaths: ['server.ts', 'server/engine.ts', 'server/workspaceRegistry.ts', 'server/versions.ts'],
      lastCheckedAt: checkedAt,
    },
    {
      id: 'structured-logging',
      name: 'Amazon CloudWatch Structured Logging',
      category: 'CloudWatch',
      status: cwLogGroup ? 'unverified' : 'not_configured',
      summary:
        'Structured JSON logger with automatic secret redaction formatted for Amazon CloudWatch Logs Insights.',
      evidence:
        cwLogGroup && onEcs
          ? `Configured CloudWatch group ${cwLogGroup}.`
          : `Structured JSON logger active locally (${getRecentStructuredLogs(100).length} buffered events, format ${logFormat.toUpperCase()}). CloudWatch log shipping activates when deployed on AWS ECS.`,
      requiredEnv: ['LOG_FORMAT', 'CLOUDWATCH_LOG_GROUP'],
      artifactPaths: ['server/logger.ts', 'deploy/monitoring/cloudwatch-dashboard.json'],
      lastCheckedAt: checkedAt,
    },
    {
      id: 'prometheus-metrics',
      name: 'Prometheus Metrics (/metrics)',
      category: 'Prometheus',
      status: 'connected',
      summary:
        'Exposes live DeployShield aggregate request, rollback, and verified order counters in Prometheus exposition format.',
      evidence: 'GET /api/metrics/prometheus requires a verified workspace session.',
      requiredEnv: [],
      artifactPaths: ['server.ts', 'deploy/monitoring/prometheus.yml'],
      lastCheckedAt: checkedAt,
    },

    // --- Gemini Server-Side AI ---
    {
      id: 'gemini-diagnosis',
      name: 'Gemini AI Evidence Diagnosis',
      category: 'Gemini AI',
      status: !geminiKeySet
        ? 'not_configured'
        : geminiLastVerifyResult === 'verified'
          ? 'connected'
          : 'unverified',
      summary: `Server-side @google/genai (${activeGeminiModel}) postmortem diagnosis with transparent rule-based fallback.`,
      evidence: !geminiKeySet
        ? 'GEMINI_API_KEY is unset; labelled rule-based fallback is active automatically.'
        : geminiLastVerifyResult === 'verified'
          ? `Verified live against ${activeGeminiModel} at ${geminiLastVerifiedAt}.`
          : geminiLastVerifyResult === 'failed'
            ? `Key present, but last check failed (${geminiLastError ?? 'unknown error'}). Fallback active.`
            : `GEMINI_API_KEY is present for ${activeGeminiModel}. Run diagnosis or click "Verify Gemini Live" to confirm live connectivity.`,
      requiredEnv: ['GEMINI_API_KEY', 'GEMINI_MODEL'],
      artifactPaths: ['server/diagnosis.ts'],
      lastCheckedAt: geminiLastVerifiedAt ?? checkedAt,
    },

    // --- Docker ---
    {
      id: 'docker-runtime',
      name: 'Docker & Container Runtime',
      category: 'Docker',
      status: fileExists('Dockerfile') ? 'unverified' : 'not_configured',
      summary:
        'Multi-stage Node 22 Debian slim Dockerfile with a non-root runtime and Docker Compose stack with optional Prometheus + Grafana monitoring profile.',
      evidence:
        'Dockerfile belongs to the backend. The infrastructure repository contains Compose.',
      requiredEnv: ['PORT', 'NODE_ENV'],
      artifactPaths: ['Dockerfile', 'docker-compose.yml', '.dockerignore'],
      lastCheckedAt: checkedAt,
    },

    // --- Optional AWS Persistence ---
    {
      id: 'dynamodb-persistence',
      name: 'Amazon DynamoDB Persistence',
      category: 'DynamoDB',
      status:
        persistence.configuredMode === 'dynamodb'
          ? persistence.verified
            ? 'connected'
            : 'unverified'
          : 'not_configured',
      summary:
        'Optional DynamoDB persistence adapter for high-volume AWS deployments alongside Firestore SaaS workspace storage.',
      evidence:
        persistence.configuredMode === 'dynamodb'
          ? persistence.verified
            ? `Verified writes to DynamoDB table ${persistence.tableName} (${persistence.region}).`
            : `Configured for ${persistence.tableName} (${persistence.region}), not yet verified${persistence.lastError ? `: ${persistence.lastError}` : ' (running in-memory fallback)'}.`
          : 'Not configured (zero AWS credentials required). Set PERSISTENCE_BACKEND=dynamodb, AWS_REGION, and DYNAMODB_TABLE_NAME on AWS to enable.',
      requiredEnv: ['PERSISTENCE_BACKEND', 'AWS_REGION', 'DYNAMODB_TABLE_NAME'],
      artifactPaths: ['server/storage.ts', 'infra/terraform/dynamodb.tf'],
      lastCheckedAt: persistence.lastSyncAt ?? checkedAt,
    },

    // --- AWS Cloud Infrastructure ---
    {
      id: 'aws-ecs-fargate',
      name: 'AWS ECS Fargate, VPC, ALB & ECR',
      category: 'AWS',
      status: onEcs || albDns || ecrRepo ? 'unverified' : 'not_configured',
      summary:
        'Multi-AZ AWS VPC, Application Load Balancer, ECR registry, and private ECS Fargate tasks defined in Terraform.',
      evidence: onEcs
        ? 'ECS container metadata URI detected in runtime environment.'
        : `Not deployed to AWS from preview runtime. Terraform templates and task definition ${fileExists('infra/terraform/ecs.tf') ? 'are ready in repository' : 'missing'}.`,
      requiredEnv: ['AWS_REGION', 'ECS_CLUSTER_NAME', 'ECS_SERVICE_NAME', 'ECR_REPOSITORY_URI', 'ALB_DNS_NAME'],
      artifactPaths: [
        'infra/terraform/ecs.tf',
        'infra/terraform/vpc.tf',
        'infra/terraform/alb.tf',
        'infra/terraform/ecr.tf',
        'deploy/ecs/task-definition.json',
      ],
      lastCheckedAt: checkedAt,
    },

    // --- GitHub OIDC & CI/CD ---
    {
      id: 'github-oidc-iam',
      name: 'GitHub Actions OIDC & CI/CD',
      category: 'GitHub',
      status: process.env.AWS_DEPLOY_ROLE_ARN ? 'unverified' : 'not_configured',
      summary:
        'Short-lived OIDC federation from GitHub Actions to scoped AWS IAM deploy role—zero permanent AWS access keys.',
      evidence: process.env.AWS_DEPLOY_ROLE_ARN
        ? 'AWS_DEPLOY_ROLE_ARN configured; OIDC token exchange executes inside GitHub Actions.'
        : 'Workflows and Terraform OIDC IAM policies are committed in repository; configure repository variable AWS_DEPLOY_ROLE_ARN in GitHub to activate.',
      requiredEnv: ['AWS_DEPLOY_ROLE_ARN'],
      artifactPaths: [
        '.github/workflows/ci.yml',
        '.github/workflows/deploy-aws.yml',
        'infra/terraform/iam.tf',
      ],
      lastCheckedAt: checkedAt,
    },

    // --- Grafana ---
    {
      id: 'grafana-monitoring',
      name: 'Grafana Dashboards',
      category: 'Grafana',
      status: grafanaUrl ? 'unverified' : 'not_configured',
      summary:
        'Pre-provisioned Grafana dashboard scraping DeployShield /metrics via Prometheus.',
      evidence: grafanaUrl
        ? `GRAFANA_URL configured (${grafanaUrl}); external dashboard reachability not probed from preview.`
        : 'Optional Grafana stack not active in preview. Configure an authorized external scraper before enabling dashboards.',
      requiredEnv: ['GRAFANA_URL'],
      artifactPaths: [
        'docker-compose.yml',
        'deploy/monitoring/prometheus.yml',
        'deploy/monitoring/grafana/dashboards/deployshield-overview.json',
      ],
      lastCheckedAt: checkedAt,
    },
  ];

  const counts = {
    connected: items.filter((i) => i.status === 'connected').length,
    unverified: items.filter((i) => i.status === 'unverified').length,
    not_configured: items.filter((i) => i.status === 'not_configured').length,
    planned: items.filter((i) => i.status === 'planned').length,
  };

  return {
    checkedAt,
    runtimeMode: onEcs ? 'aws_ecs_fargate' : 'local_or_preview',
    awsCredentialsRequired: false,
    persistence,
    counts,
    items,
  };
}
