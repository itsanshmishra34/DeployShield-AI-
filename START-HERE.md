# DeployShield AI V2.0 — local replacement acceptance

Extract the three folders side by side. Each README.md contains the latest setup and publication instructions. Each folder can be its own GitHub repository. No hosting credentials are included.

Both TypeScript checks and builds passed. The final backend ran 22 tests with zero failures and the frontend ran 2 with zero failures. The submitted workspace migration executed on a fresh local PostgreSQL database alongside Supabase Auth. The browser submitted a registration and the local Auth service processed the verification link. The automated walkthrough did not reach a verified signed-in dashboard after the redirect. Full sign-in, onboarding, password reset, tenant isolation and rollback on this replacement are pending acceptance. Earlier Firebase emulator reports are historical. Four existing private screens were reconnected during this audit.

This is a local development candidate. No remote Supabase project, GitHub publication, AWS provisioning, Docker build, live URL or Google sign-in was verified. Existing Firebase accounts and documents were not accessed or migrated. Setup.md explains how to run the local instance. The application router uses a single in-memory process for release decisions.

