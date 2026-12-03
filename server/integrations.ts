import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IntegrationItem, IntegrationsReport } from '../src/types.ts';
import { getConfiguredGeminiModel, isGeminiConfigured } from './diagnosis.ts';
import { loadFirebaseAppletConfig } from './firebaseAuth.ts';
import { getRecentStructuredLogs } from './logger.ts';
import { persistenceAdapter } from './storage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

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
  const firebaseCfg = loadFirebaseAppletConfig();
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
      id: 'firebase-auth-firestore',
      name: 'Firebase Auth & Cloud Firestore',
      category: 'Identity & Persistence',
      status: firebaseCfg ? 'connected' : 'not_configured',
      summary:
        'Managed authentication (Google Sign-In + Email/Password) with server-side Firebase ID token verification and hardened workspace-isolated Firestore persistence.',
      evidence: firebaseCfg
        ? `Project "${firebaseCfg.projectId}" connected with Firestore database "${(firebaseCfg as Record<string, unknown>).firestoreDatabaseId ?? '(default)'}" and deployed security rules.`
        : 'firebase-applet-config.json not configured.',
      requiredEnv: [],
      artifactPaths: ['firebase-applet-config.json', 'firestore.rules', 'server/firebaseAuth.ts'],
      lastCheckedAt: checkedAt,
    },
    {
      id: 'core-engine',
      name: 'DeployShield Protection Engine',
      category: 'Runtime Core',
      status: 'connected',
      summary:
        'Workspace- and project-isolated Node.js + Express release protection engine with Stable V1, Candidate V2, synthetic canary monitor, and evidence-based promotion.',
      evidence: `Active in-process on port ${process.env.PORT || 3000} · Health endpoints /healthz and /readyz live · Strict Firebase Auth & RBAC enforced on all protected routes.`,
      requiredEnv: [],
      artifactPaths: ['server.ts', 'server/engine.ts', 'server/workspaceRegistry.ts', 'server/versions.ts'],
      lastCheckedAt: checkedAt,
    },
    {
      id: 'structured-logging',
      name: 'Amazon CloudWatch Structured Logging',
      category: 'CloudWatch',
      status: cwLogGroup && onEcs ? 'connected' : 'unverified',
      summary:
        'Structured JSON logger with automatic secret redaction formatted for Amazon CloudWatch Logs Insights.',
      evidence:
        cwLogGroup && onEcs
          ? `Streaming JSON logs to CloudWatch group ${cwLogGroup}.`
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
      evidence: 'Live scrape endpoint available at GET /metrics using real backend counters.',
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
      status: fileExists('Dockerfile') && fileExists('docker-compose.yml') ? 'unverified' : 'not_configured',
      summary:
        'Multi-stage non-root Node 22 Alpine Dockerfile and Docker Compose stack with optional Prometheus + Grafana monitoring profile.',
      evidence:
        'Dockerfile and docker-compose.yml are committed in repository. Container build is not executed inside preview sandbox.',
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
      status: onEcs ? 'connected' : albDns || ecrRepo ? 'unverified' : 'not_configured',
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
        : 'Optional Grafana stack not active in preview. Start locally with `docker compose --profile monitoring up`.',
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
