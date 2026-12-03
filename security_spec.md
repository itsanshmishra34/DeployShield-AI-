# DeployShield AI — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Verified Identity Gate**: Every authenticated write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **PII Isolation**: User private info (`/users/{userId}/private/{docId}`) and profiles (`/users/{userId}`) are strictly readable and writable only by `request.auth.uid == userId`.
3. **Workspace Tenant Isolation**: A user can only read or write a workspace or its subcollections (`members`, `projects`, `notifications`, `auditLogs`, `integrations`) if they have a valid membership document at `/workspaces/{workspaceId}/members/{request.auth.uid}`.
4. **RBAC Role Hierarchy**:
   - `owner`: Full workspace control including workspace deletion, role changes, member removal, invitations, projects, integrations, releases.
   - `admin`: Manage members/invitations (non-owner), workspace settings, projects, integrations, releases.
   - `developer`: Create/update projects, run releases/tests, record notifications and audit logs; cannot delete workspaces or change member roles.
   - `viewer`: Read-only access to workspace data, projects, incidents, notifications, and audit logs (may mark notifications read).
5. **Immutable Audit Trail**: `/workspaces/{workspaceId}/auditLogs/{logId}` entries cannot be updated or altered after creation, and `actorUid` must equal `request.auth.uid`.
6. **Atomic Workspace Bootstrap**: Creating a workspace requires an atomic batch that simultaneously creates `/workspaces/{workspaceId}/members/{request.auth.uid}` with role `owner` via `existsAfter()`.
7. **Terminal Invitation Locking**: Once a `/workspaceInvitations/{invitationId}` reaches `accepted` or `revoked`, no further transitions are permitted.
8. **No Secret Storage in Firestore**: Integration documents only hold non-secret metadata (region, endpoint, repository, enabled flag).

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unauthenticated Read/Write**: Reading `/workspaces/ws-1` or `/users/u-1` without auth.
2. **Unverified Email Write**: Creating `/workspaces/ws-1` when `request.auth.token.email_verified == false`.
3. **Cross-User PII Read**: User B attempting `get` on `/users/userA/private/info`.
4. **Shadow Field Injection on User Profile**: Creating `/users/userA` with extra ghost field `isAdmin: true`.
5. **Cross-Tenant Workspace Read**: User B (not a member of `ws-alpha`) reading `/workspaces/ws-alpha/projects/proj-1`.
6. **Privilege Escalation Self-Role Update**: A `viewer` attempting to update `/workspaces/ws-alpha/members/{viewerUid}` to `role: "owner"`.
7. **Viewer Project Creation**: A `viewer` attempting to create `/workspaces/ws-alpha/projects/proj-rogue`.
8. **Audit Log Tampering**: Even a workspace `owner` attempting to `update` an existing `/workspaces/ws-alpha/auditLogs/log-1`.
9. **Actor Identity Spoofing**: Creating an audit log with `actorUid: "victim-uid"` when signed in as `attacker-uid`.
10. **Path ID Poisoning**: Creating a project with a 500-character invalid document ID containing `../` or spaces.
11. **Terminal State Bypass on Invitation**: Updating a `revoked` invitation back to `status: "accepted"`.
12. **Client-Forged Timestamp / Value Poisoning**: Creating a project with a forged `createdAt` not matching `request.time`, or an oversized `name` exceeding 80 characters.
