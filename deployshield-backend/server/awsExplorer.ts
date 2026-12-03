import { DescribeTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import type {
  AwsDeploymentControlState,
  AwsEnvironmentReport,
  AwsResourceServiceStatus,
} from '../src/types.ts';
import { logStructured } from './logger.ts';

const SCOPE_NOTICE =
  'Strictly scoped to Amazon ECS service updates and ALB listener rule weighted target-group shifts. Arbitrary AWS CLI or destructive infrastructure commands are never executed.';

const workspaceAwsControl = new Map<string, AwsDeploymentControlState>();

function getOrCreateControlState(workspaceId: string): AwsDeploymentControlState {
  const existing = workspaceAwsControl.get(workspaceId);
  if (existing) return existing;

  const clusterArn = process.env.ECS_CLUSTER_ARN?.trim() || null;
  const serviceArn = process.env.ECS_SERVICE_NAME?.trim() || null;
  const initial: AwsDeploymentControlState = {
    productionAutomationApproved: false,
    approvedBy: null,
    approvedAt: null,
    ecsClusterArn: clusterArn,
    clusterArn,
    ecsServiceName: serviceArn,
    serviceArn,
    albListenerArn: process.env.ALB_LISTENER_ARN?.trim() || null,
    stableTargetGroupArn: process.env.ALB_STABLE_TARGET_GROUP_ARN?.trim() || null,
    candidateTargetGroupArn: process.env.ALB_CANDIDATE_TARGET_GROUP_ARN?.trim() || null,
    activeStableWeight: 100,
    activeCandidateWeight: 0,
    lastAdapterAction: null,
    lastActionSummary: null,
    lastAdapterActionAt: null,
    lastActionAt: null,
    scopeNotice: SCOPE_NOTICE,
  };
  workspaceAwsControl.set(workspaceId, initial);
  return initial;
}

function hasAwsCredentialsInEnv(): boolean {
  return Boolean(
    (process.env.AWS_ACCESS_KEY_ID?.trim() && process.env.AWS_SECRET_ACCESS_KEY?.trim()) ||
      process.env.AWS_WEB_IDENTITY_TOKEN_FILE?.trim() ||
      process.env.ECS_CONTAINER_METADATA_URI_V4?.trim()
  );
}

export async function inspectAwsEnvironment(
  workspaceId: string
): Promise<AwsEnvironmentReport> {
  const checkedAt = new Date().toISOString();
  const region = (process.env.AWS_REGION || 'us-east-1').trim();
  const credentialsConfigured = hasAwsCredentialsInEnv();
  const control = getOrCreateControlState(workspaceId);

  const onFargate = Boolean(
    process.env.ECS_CONTAINER_METADATA_URI_V4 || process.env.ECS_CONTAINER_METADATA_URI
  );
  const ecrRepo = process.env.ECR_REPOSITORY_URI?.trim() || null;
  const albDns = process.env.ALB_DNS_NAME?.trim() || null;
  const cwLogGroup = process.env.CLOUDWATCH_LOG_GROUP?.trim() || null;
  const dynamoTable = process.env.DYNAMODB_TABLE_NAME?.trim() || null;
  const snsTopicArn = process.env.SNS_ALERT_TOPIC_ARN?.trim() || null;

  let dynamoStatus: 'connected' | 'unverified' | 'not_configured' = 'not_configured';
  let dynamoDetail =
    'DYNAMODB_TABLE_NAME not configured. Running with in-memory release state persistence.';
  let dynamoVerifiedAt: string | null = null;

  if (dynamoTable) {
    if (credentialsConfigured) {
      try {
        const client = new DynamoDBClient({ region });
        const resp = await client.send(new DescribeTableCommand({ TableName: dynamoTable }));
        dynamoStatus = 'connected';
        dynamoVerifiedAt = checkedAt;
        dynamoDetail = `Verified DynamoDB table "${dynamoTable}" (${resp.Table?.TableStatus ?? 'ACTIVE'}) in ${region}.`;
      } catch (err) {
        dynamoStatus = 'unverified';
        dynamoDetail = `DynamoDB table "${dynamoTable}" configured, but DescribeTable verification failed: ${err instanceof Error ? err.message.slice(0, 120) : 'AWS error'}.`;
      }
    } else {
      dynamoStatus = 'unverified';
      dynamoDetail = `Table "${dynamoTable}" configured in environment, but no AWS IAM credentials or OIDC role are active in this runtime.`;
    }
  }

  const services: AwsResourceServiceStatus[] = [
    {
      id: 'aws-ecs',
      service: 'ECS',
      displayName: 'Amazon ECS Cluster & Service',
      status: onFargate
        ? 'connected'
        : control.ecsClusterArn
          ? 'unverified'
          : 'not_configured',
      region,
      resourceIdentifier: control.ecsClusterArn || control.ecsServiceName,
      identifier: control.ecsClusterArn || control.ecsServiceName || 'deployshield-cluster (terraform)',
      detail: onFargate
        ? 'Active ECS task metadata endpoint detected inside container runtime.'
        : control.ecsClusterArn
          ? `ECS Cluster "${control.ecsClusterArn}" registered; awaiting live AWS IAM session verification.`
          : 'No ECS cluster ARN configured in runtime environment. Terraform & task definition templates ready in deploy/aws/ and infra/terraform/.',
      verifiedAt: onFargate ? checkedAt : null,
    },
    {
      id: 'aws-fargate',
      service: 'Fargate',
      displayName: 'AWS Fargate Serverless Compute',
      status: onFargate ? 'connected' : 'not_configured',
      region,
      resourceIdentifier: process.env.ECS_CONTAINER_METADATA_URI_V4 ?? null,
      identifier: process.env.ECS_CONTAINER_METADATA_URI_V4 ?? 'local-container-runtime',
      detail: onFargate
        ? 'Running on AWS Fargate serverless compute engine.'
        : 'Currently running in Google AI Studio preview / local Node.js container (not on AWS Fargate).',
      verifiedAt: onFargate ? checkedAt : null,
    },
    {
      id: 'aws-ecr',
      service: 'ECR',
      displayName: 'Amazon ECR Container Registry',
      status: ecrRepo ? 'unverified' : 'not_configured',
      region,
      resourceIdentifier: ecrRepo,
      identifier: ecrRepo || 'deployshield-ai (infra/terraform/ecr.tf)',
      detail: ecrRepo
        ? `ECR repository URI "${ecrRepo}" configured.`
        : 'ECR_REPOSITORY_URI not set in runtime environment. Provisioned via infra/terraform/ecr.tf during GitHub Actions OIDC deployment.',
      verifiedAt: null,
    },
    {
      id: 'aws-alb',
      service: 'ALB',
      displayName: 'Application Load Balancer (Weighted Canary)',
      status:
        control.albListenerArn && onFargate
          ? 'connected'
          : control.albListenerArn || albDns
            ? 'unverified'
            : 'not_configured',
      region,
      resourceIdentifier: control.albListenerArn || albDns,
      identifier:
        control.albListenerArn ||
        control.stableTargetGroupArn ||
        albDns ||
        'alb-weighted-target-groups (infra/terraform/alb.tf)',
      detail:
        control.albListenerArn || albDns || control.stableTargetGroupArn
          ? `ALB listener / target groups registered for weighted routing.`
          : 'No Application Load Balancer ARN configured in runtime environment. Defined in infra/terraform/alb.tf.',
      verifiedAt: control.albListenerArn && onFargate ? checkedAt : null,
    },
    {
      id: 'aws-cloudwatch',
      service: 'CloudWatch',
      displayName: 'Amazon CloudWatch Structured Logs & Alarms',
      status: cwLogGroup && onFargate ? 'connected' : 'unverified',
      region,
      resourceIdentifier: cwLogGroup || '/ecs/deployshield-ai',
      identifier: cwLogGroup || '/ecs/deployshield-ai',
      detail:
        cwLogGroup && onFargate
          ? `Streaming structured JSON logs to CloudWatch log group "${cwLogGroup}".`
          : 'Structured JSON logger with secret redaction is active in-process; external CloudWatch log stream delivery is not verified outside AWS ECS.',
      verifiedAt: cwLogGroup && onFargate ? checkedAt : null,
    },
    {
      id: 'aws-dynamodb',
      service: 'DynamoDB',
      displayName: 'Amazon DynamoDB Release State Store',
      status: dynamoStatus,
      region,
      resourceIdentifier: dynamoTable,
      identifier: dynamoTable || 'in-memory-fallback (DYNAMODB_TABLE_NAME unset)',
      detail: dynamoDetail,
      verifiedAt: dynamoVerifiedAt,
    },
    {
      id: 'aws-sns',
      service: 'SNS',
      displayName: 'Amazon SNS Incident Escalation Topic',
      status: snsTopicArn ? 'unverified' : 'not_configured',
      region,
      resourceIdentifier: snsTopicArn,
      identifier: snsTopicArn || 'in-app-workspace-notifications (SNS unset)',
      detail: snsTopicArn
        ? `SNS escalation topic "${snsTopicArn}" configured; awaiting IAM publish verification.`
        : 'SNS_ALERT_TOPIC_ARN is not configured. Incident escalations are recorded in workspace notifications and audit logs.',
      verifiedAt: null,
    },
  ];

  return {
    checkedAt,
    credentialsConfigured,
    region,
    callerIdentityArn: process.env.AWS_DEPLOY_ROLE_ARN?.trim() || null,
    callerAccountId: null,
    services,
    resources: services,
    deploymentControl: { ...control },
  };
}

export function updateAwsDeploymentTargets(params: {
  workspaceId: string;
  ecsClusterArn?: string;
  clusterArn?: string;
  ecsServiceName?: string;
  serviceArn?: string;
  albListenerArn?: string;
  stableTargetGroupArn?: string;
  candidateTargetGroupArn?: string;
}): AwsDeploymentControlState {
  const control = getOrCreateControlState(params.workspaceId);
  const nextCluster = params.ecsClusterArn ?? params.clusterArn;
  if (nextCluster !== undefined) {
    const val = nextCluster.trim().slice(0, 200) || null;
    control.ecsClusterArn = val;
    control.clusterArn = val;
  }
  const nextService = params.ecsServiceName ?? params.serviceArn;
  if (nextService !== undefined) {
    const val = nextService.trim().slice(0, 120) || null;
    control.ecsServiceName = val;
    control.serviceArn = val;
  }
  if (params.albListenerArn !== undefined) {
    control.albListenerArn = params.albListenerArn.trim().slice(0, 200) || null;
  }
  if (params.stableTargetGroupArn !== undefined) {
    control.stableTargetGroupArn = params.stableTargetGroupArn.trim().slice(0, 200) || null;
  }
  if (params.candidateTargetGroupArn !== undefined) {
    control.candidateTargetGroupArn =
      params.candidateTargetGroupArn.trim().slice(0, 200) || null;
  }
  return { ...control };
}

export function setAwsProductionAutomationApproval(params: {
  workspaceId: string;
  approved: boolean;
  actorEmail: string;
  clusterArn?: string;
  serviceArn?: string;
  stableTargetGroupArn?: string;
  candidateTargetGroupArn?: string;
}): AwsDeploymentControlState {
  updateAwsDeploymentTargets({
    workspaceId: params.workspaceId,
    clusterArn: params.clusterArn,
    serviceArn: params.serviceArn,
    stableTargetGroupArn: params.stableTargetGroupArn,
    candidateTargetGroupArn: params.candidateTargetGroupArn,
  });
  const control = getOrCreateControlState(params.workspaceId);
  control.productionAutomationApproved = params.approved;
  control.approvedBy = params.approved ? params.actorEmail : null;
  control.approvedAt = params.approved ? new Date().toISOString() : null;
  const now = new Date().toISOString();
  const msg = params.approved
    ? `Production ECS/ALB deployment control approved by ${params.actorEmail}.`
    : `Production ECS/ALB deployment control revoked by ${params.actorEmail}.`;
  control.lastAdapterAction = msg;
  control.lastActionSummary = msg;
  control.lastAdapterActionAt = now;
  control.lastActionAt = now;

  logStructured(
    'info',
    'aws_automation_approval_changed',
    msg,
    {
      workspaceId: params.workspaceId,
      approved: params.approved,
      actorEmail: params.actorEmail,
    }
  );

  return { ...control };
}

export function executeAwsAdapterTrafficShift(params: {
  workspaceId: string;
  candidateWeight: number;
  actionType: 'weight_shift' | 'emergency_rollback';
  actorEmail: string;
}): AwsDeploymentControlState {
  const control = getOrCreateControlState(params.workspaceId);
  if (!control.productionAutomationApproved) {
    throw new Error(
      'Production automation approval is required before executing ECS/ALB traffic control actions.'
    );
  }

  const candidateWeight =
    params.actionType === 'emergency_rollback'
      ? 0
      : Math.max(0, Math.min(100, Math.round(params.candidateWeight)));
  const stableWeight = 100 - candidateWeight;
  const now = new Date().toISOString();

  control.activeStableWeight = stableWeight;
  control.activeCandidateWeight = candidateWeight;
  const msg =
    params.actionType === 'emergency_rollback'
      ? `Simulated target group rollback to 100% Stable (${control.stableTargetGroupArn || 'v1-target-group'}) recorded locally by ${params.actorEmail}.`
      : `Simulated target group shift to ${stableWeight}% Stable / ${candidateWeight}% Candidate staged by ${params.actorEmail}.`;
  control.lastAdapterAction = msg;
  control.lastActionSummary = msg;
  control.lastAdapterActionAt = now;
  control.lastActionAt = now;

  logStructured('info', 'aws_adapter_traffic_shift', msg, {
    workspaceId: params.workspaceId,
    stableWeight,
    candidateWeight,
    albListenerArn: control.albListenerArn,
  });

  return { ...control };
}
