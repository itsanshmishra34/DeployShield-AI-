# Operator guide

## First session

Register with email/password and follow the verification message, or sign in with the configured Google provider. Choose a workspace type and name. Onboarding records your role title and first application’s release labels, environment and authorized target declaration. Leave the external URL empty to use the built-in staging demonstration. A reviewer with read access can inspect a workspace. A developer, admin or owner is required for release mutations.

## Configure and run a release

1. Select the intended workspace and project in the console. Additional protected-app configurations are created under **Projects**. Enter the project name, framework, environment, version labels, health path and transaction template where applicable. Selecting labels records configuration.
2. Use **Transaction Builder** to inspect a built-in journey and its assertions. For ShieldMart, validate the purchase and the recorded order. Use only authorized test systems. API Studio shows per-case outcomes for its test collection.
3. In **Release Center**, choose the candidate fault or healthy behavior, review policy and deploy to the staging canary. Observe the initial weights. Production-policy controls can require approval and recent authentication.
4. From **Transaction Lab**, run health, checkout, comparison or the guided drill. In **ShieldMart**, add a product, submit a synthetic purchase and inspect the order ID. The guided drill changes the active engine state.
5. Inspect request records and traffic percentages. If the candidate meets the gate, promote to the next stage. On failure, review the stable control, rollback history and recovery ledger.
6. In **Incident Center**, open an incident. Request the optional diagnosis, review its source and download Markdown or JSON. Treat the export as workspace data. The security audit CSV is a separate role-restricted export.
7. **Integration Status** and **AWS Resource Explorer** show configuration and available checks. Link a permitted GitHub repository in Repository Explorer. Production-weight controls in the AWS panel record local adapter state.

## Working with a team

Use **Team Management** to invite a verified address and assign a suitable role. A recipient accepts a pending invitation from the matching account. Membership and the active workspace control what a user can access. **Account Settings** supports account/profile controls; cleanup of retained audit or cloud records is an operator responsibility. See [Security](SECURITY.md) and [Privacy policy](PRIVACY_POLICY.md).
