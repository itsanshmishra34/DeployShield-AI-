# CI and deployment boundaries

Each repo checks out and builds independently. The frontend runs npm ci and its typechecked production build. Backend CI runs deterministic install, typecheck, compilation, tests and a Docker build. Infrastructure CI checks Terraform formatting and configuration. Manual deployment workflows use environment-scoped OIDC roles. Refer to [Deployment](DEPLOYMENT.md) for required variables, approval, provider resources, smoke tests and cleanup. No remote run is recorded.

The pipeline builder exports a backend verification workflow. Source checkout and npm install are mandatory bootstrap steps. The optional release stages run named tests; the export cannot deploy an external application by itself. Templates saved in the builder last for the current page session.
