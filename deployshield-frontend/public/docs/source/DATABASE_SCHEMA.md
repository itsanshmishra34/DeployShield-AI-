# Firestore schema and evidence storage

## Collections and fields

The web client reads and writes the following collections. The blueprint below is drawn from `firebase-blueprint.json`; `firestore.rules` and the client operations in `src/lib/firestoreService.ts` are the binding implementation. Optional project configuration includes version labels, environment, target URLs, health path, template and authorization settings.

| Path | Purpose | Declared fields |
| --- | --- | --- |
| `/users/{userId}` | Owner user profile. | `uid` · `fullName` · `photoUrl` · `roleTitle` · `onboardingCompleted` · `onboardingStep` · `themePreference` · `activeWorkspaceId` · `notifyDeployments` · `notifyRollbacks` · `notifyIncidents` · `notifyInvitations` · `createdAt` · `updatedAt` |
| `/users/{userId}/private/{docId}` | Private PII document for the user. | `uid` · `email` · `lastLoginAt` · `sessionDevice` · `createdAt` · `updatedAt` |
| `/workspaceMemberships/{membershipId}` | User workspace membership index. | `uid` · `workspaceId` · `workspaceName` · `workspaceType` · `role` · `createdAt` · `updatedAt` |
| `/workspaceInvitations/{invitationId}` | Workspace invitations. | `id` · `workspaceId` · `workspaceName` · `email` · `role` · `status` · `invitedBy` · `invitedByName` · `createdAt` · `updatedAt` |
| `/workspaces/{workspaceId}` | Tenant workspaces. | `id` · `name` · `slug` · `type` · `ownerId` · `description` · `defaultEnvironment` · `createdAt` · `updatedAt` |
| `/workspaces/{workspaceId}/members/{memberUid}` | Workspace members and RBAC roles. | `uid` · `workspaceId` · `displayName` · `email` · `role` · `invitedBy` · `invitationId` · `createdAt` · `updatedAt` |
| `/workspaces/{workspaceId}/projects/{projectId}` | Workspace projects. | `id` · `workspaceId` · `name` · `slug` · `description` · `framework` · `githubRepoFullName` · `githubBranch` · `githubLastCommitSha` · `environment` · `stableVersion` · `candidateVersion` · `targetUrl` · `candidateUrl` · `healthCheckPath` · `transactionTemplateId` · `authorizedTarget` · `status` · `createdBy` · `createdAt` · `updatedAt` |
| `/workspaces/{workspaceId}/notifications/{notificationId}` | Workspace notifications. | `id` · `workspaceId` · `projectId` · `type` · `severity` · `title` · `message` · `read` · `actorUid` · `createdAt` · `updatedAt` |
| `/workspaces/{workspaceId}/auditLogs/{logId}` | Immutable workspace audit trail. | `id` · `workspaceId` · `projectId` · `resourceId` · `actorUid` · `actorEmail` · `action` · `summary` · `previousState` · `resultingState` · `correlationId` · `outcome` · `createdAt` |
| `/workspaces/{workspaceId}/integrations/{providerId}` | Workspace integration metadata. | `id` · `workspaceId` · `provider` · `enabled` · `region` · `endpoint` · `repository` · `notes` · `updatedBy` · `createdAt` · `updatedAt` |


```mermaid
erDiagram
  USER ||--o{ MEMBERSHIP : indexes
  WORKSPACE ||--o{ MEMBERSHIP : contains
  WORKSPACE ||--o{ MEMBER : authorizes
  USER ||--o{ MEMBER : holds
  WORKSPACE ||--o{ PROJECT : protects
  WORKSPACE ||--o{ INVITATION : issues
  WORKSPACE ||--o{ AUDIT_LOG : records
  WORKSPACE ||--o{ NOTIFICATION : emits
  WORKSPACE ||--o{ INTEGRATION : configures
```

## Relationships and rules

The canonical permission record is `workspaces/{workspaceId}/members/{uid}`. The separate user-scoped index uses the key `{uid}_{workspaceId}` for workspace discovery. Workspace creation batches the parent, owner member and index entry. Invite acceptance links the invited email, workspace and role. Client queries for pending/sent invitations include the recipient or sender predicate that their rules require.

Rules constrain identity, permitted fields and timestamps. An audit log can be created by an eligible member; updates and deletes are denied in the client rules. Private login details sit under the user, while the workspace member record includes contact information used by the team.

## Where releases and incidents live

There is no Firestore release or incident collection in this snapshot. Live traffic, request metrics, checkout orders, incidents, policy state and idempotency records belong to the per-process release engine. The optional DynamoDB adapter writes selected incident, order and event payloads. The DynamoDB table uses `pk = workspaceId:projectId` and a type/time/ID sort key. Restore reads up to one DynamoDB page and 250 recent items per category. Older rows without a reliable workspace mapping require operator migration and are left intact. Reconstruction of the in-flight controller state is outside its scope. [Architecture](ARCHITECTURE.md)
