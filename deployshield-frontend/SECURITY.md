# Security model and operational limits

## Identity and scope

The backend validates a Firebase ID token’s algorithm, key identifier, signature, issuer, audience, timestamps and verified-email state. Workspace requests use the caller’s token to read the matching Firestore member record. A client-supplied role has no authority. Owner, admin, developer, security auditor and viewer permissions differ by endpoint. The session-only identity endpoint is available before a user has chosen a workspace. Some high-impact operations additionally require a recent sign-in.

Firestore rules default to deny. Verified members can read workspace subcollections. Private profile details are owner-scoped. Invitations can be queried by matching recipient or sender and reviewed by authorized workspace administrators. Membership and index documents are used for different purposes. Apply and test rules for the correct database. [Firebase token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens) · [Firestore REST authorization](https://firebase.google.com/docs/firestore/use-rest-api)

## Operational controls

- JSON request size and per-process rate limits bound requests. Checkout and rollback support idempotency. A reused checkout key with a different payload returns a conflict.
- Use workspace-scoped GitHub credentials for an authorized test repository. The optional server token requires an explicit GITHUB_WORKSPACE_ID matching the selected workspace. OAuth state and HMAC-signed webhooks are separate mechanisms.
- Keep secrets in server environment settings or the deployment’s secret store. Only allowlisted public Firebase web settings reach the browser. Logs redact known secret-shaped fields. Exports can contain evidence and identifiers; recipients must handle them as workspace data.
- Gemini receives selected incident evidence and can propose a cause. Traffic decisions use engine rules. Operators must review model output and limit data sent to third parties.
- Use ShieldMart or systems you are authorized to operate. Network egress restriction and operator-side verification of external target ownership are important before exposing configurable journeys to untrusted users.

## Evaluation boundary

Session revocation and role gates are exercised locally. Distributed session invalidation, sustained load, cloud IAM behavior, comprehensive security review and regulatory compliance were not established. Some records and limits live in one process. A production deployment needs managed secrets, TLS, independently reviewed rules, constrained egress, tenant-aware persistence and integration tests covering the intended environment. [Known limitations](KNOWN_LIMITATIONS.md)
