# DeployShield AI — Database Schema & Firestore Rules

DeployShield AI uses **Cloud Firestore** for multi-tenant workspace data persistence, user profiles, project configurations, and audit logging.

---

## 1. Firestore Collection Structure

```mermaid
graph TD
    Users["/users/{userId}"] --> UserPrivate["/private/{docId}"]
    Memberships["/workspaceMemberships/{membershipId}"]
    Invitations["/workspaceInvitations/{invitationId}"]
    Workspaces["/workspaces/{workspaceId}"] --> Members["/members/{memberId}"]
    Workspaces --> Projects["/projects/{projectId}"]
    Workspaces --> Notifications["/notifications/{notificationId}"]
    Workspaces --> AuditLogs["/auditLogs/{logId}"]
    Workspaces --> Integrations["/integrations/{integrationId}"]
```

---

## 2. Key Collections & Schema Records

### `/users/{userId}`
- **Purpose**: User profile record.
- **Fields**: `uid`, `fullName`, `photoUrl`, `roleTitle`, `onboardingCompleted`, `themePreference`, `createdAt`, `updatedAt`.

### `/workspaces/{workspaceId}`
- **Purpose**: Workspace record.
- **Fields**: `id`, `name`, `slug`, `type` (`personal` | `team`), `ownerId`, `defaultEnvironment`, `createdAt`, `updatedAt`.

### `/workspaces/{workspaceId}/projects/{projectId}`
- **Purpose**: Protected project configuration.
- **Fields**: `id`, `workspaceId`, `name`, `slug`, `environment`, `stableVersion`, `candidateVersion`, `authorizedTarget`, `status`, `createdBy`, `createdAt`, `updatedAt`.

### `/workspaces/{workspaceId}/auditLogs/{logId}`
- **Purpose**: Immutable append-only audit trail.
- **Fields**: `id`, `workspaceId`, `actorUid`, `actorEmail`, `action`, `summary`, `createdAt`.

---
*DeployShield AI V1.5 Database Schema Documentation*
