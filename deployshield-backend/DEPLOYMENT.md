# DeployShield AI V2.0 · local Supabase edition

The three folders are independent repositories. Upload their contents separately to GitHub. Treat earlier Firebase verification and historical architecture documents as records of the preceding release candidate. This setup supersedes their identity and database instructions.

1. Install Node 24, Docker and the Supabase CLI. From deployshield-infrastructure run `supabase start`. The CLI applies the migration in supabase/migrations on a new local instance. Use `supabase status` to view the API URL, local mailbox URL and **publishable (or anon)** key. Keep secret/service-role keys out of frontend configuration.
2. In deployshield-backend copy .env.example to .env. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to the local API URL and publishable key. Set FRONTEND_ORIGINS to http://localhost:5173. Run `npm ci`, `npm run build`, then `npm start`.
3. In deployshield-frontend copy .env.example to .env.local. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to the same values and VITE_API_BASE_URL to http://localhost:3000. Run `npm ci` and `npm run dev`. Open http://localhost:5173 in your browser.
4. Register a disposable account. Open the confirmation link from the local Supabase mailbox in the same browser. Complete terms and onboarding. From Release Center open Presentation Mode, start the demo, open Incident Center and inspect the report and three recovery transactions. Use Release Comparison for a matched experiment. The canary operates inside the application process.
5. Remote deployment needs authorized GitHub access, hosting, approved AWS spending and a reachable identity service. Google OAuth requires a configured Google client and matching callback URL. No hosted Supabase project was created. Pre-existing Firebase data has not been imported. Preserve source exports and verify an identity mapping before any migration.

The SQL migration creates an isolated PostgreSQL schema with authenticated read/write functions and transactional role checks. The backend validates access tokens against Supabase Auth. Email verification is enabled in the local config. See the acceptance note at the root of the ZIP for this build's test boundaries.

## Previous release deployment reference

# Deployment and publication

Status on 3 December 2026: unpublished release candidate. The local repositories have independent Git histories. The source ZIPs omit Git metadata. Backend, frontend, public evaluation and CI URLs are pending.

## Create the private remotes

From each extracted repository root, with Git and an authorized GitHub CLI session, run these commands. The directory name must match the requested repository. Check whether a remote already exists first; if it does, clone it separately, review and integrate changes through a branch.

```bash
git init -b main
git add .
git diff --cached --stat
git commit -m "Prepare DeployShield competition release candidate"
gh repo create "$(basename "$PWD")" --private --source=. --remote=origin --push
```

Enable required PR checks and deployment reviewers. Never force-push over an existing remote. New export commits get new SHAs. Record each accepted remote SHA and actual CI URL together before a final tag.

## Backend first

Use one approved ECS service, ECR repository, ACM certificate and DNS name matching that certificate. Route HTTPS to the service through ALB. The Terraform root is terraform/ in the infrastructure repository. A registered custom domain is required for a certificate covering your API hostname. Review IAM permissions, data region, budget and cleanup before provisioning. In-memory routing requires exactly one running task. A stop-before-start deployment trades availability for one active controller. Export incident evidence before deploying.

In the backend GitHub environment set AWS_REGION, AWS_DEPLOY_ROLE_ARN, ECR_REPOSITORY, ECS_CLUSTER, ECS_SERVICE and ALB_BASE_URL (the HTTPS custom origin). The workflow assumes a scoped AWS role through OIDC, tests, pushes sha-<commit> to ECR, renders the current service task definition, waits for ECS stability and probes health and readiness. Protect the environment and restrict its OIDC trust to the matching repository and environment. Configure runtime Firebase settings, allowed frontend origins and optional managed secrets in the task definition. Bootstrap ECR and an initial usable image before starting a new service. An isolated app rollback does not alter the ECS service.

## Frontend second

Use an approved private S3 bucket and a CloudFront distribution with origin access control. Permit the distribution to read only the intended bucket. Use HTTPS, a default root object of index.html and the viewer-request function under cloudfront/ in the infrastructure repo to map SPA routes and /docs/ to their index documents. Leave actual assets and documentation filenames intact. Add the frontend hostname to Firebase Authentication authorized domains.

In the frontend production GitHub environment set all VITE_FIREBASE_* web settings, VITE_API_BASE_URL, FRONTEND_URL, FRONTEND_BUCKET, DISTRIBUTION_ID, AWS_REGION and a frontend-specific AWS_DEPLOY_ROLE_ARN. Grant it scoped static object upload/list and distribution invalidation permissions. Dispatch the frontend deployment after the backend readiness check succeeds. Do not put private tokens in VITE_* variables.

## Infrastructure approval and cleanup

Provide an existing restricted, encrypted S3 Terraform state bucket. Configure TF_BACKEND_CONFIG with approved bucket, region and key; enable state locking and bucket versioning. Set TF_VARS_JSON in the plan environment. Supply separate scoped OIDC plan and apply roles. Set required human reviewers on infrastructure-apply before enabling ENABLE_APPROVED_APPLY. Plans can contain sensitive infrastructure metadata; the workflow retains them for one day. The local validation used backend=false with no credentials. No apply was run.

For a disposable stack, inventory dependent resources, export needed evidence, review terraform plan -destroy, obtain authorization, then apply only that reviewed destruction plan. Check separately retained images, logs, backups, DNS, snapshots, distribution and state bucket. Fargate tasks, NAT gateways, public IPv4, ALB, data transfer, logs and optional storage can accrue charges. Use the AWS Pricing Calculator with actual region, traffic and run duration.

## Live acceptance

Capture the serving release SHAs and CI URLs. Visit /, /evaluate and /docs/ in a new browser context. Refresh a protected deep link, verify the sign-in redirect and confirm API denial without identity. Register two authorized staging accounts and test cross-tenant denial and viewer restrictions. Run Presentation Mode, export the incident and check control, rollback and all three routed recovery orders. Sign out and refresh. Record the real HTTPS URLs and outcomes before tagging.
