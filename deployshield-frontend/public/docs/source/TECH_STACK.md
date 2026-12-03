# Technology choices

| Technology | Where it runs and why it fits | Alternative and trade-off |
| --- | --- | --- |
| TypeScript, React and React DOM | Typed browser console, shared request/state types and component-based operator views. | A server-rendered console would need a different approach to live state and local interactions. |
| Vite and its React plugin | Independent frontend development server and production asset bundling. | A separate frontend server eases independent scaling but adds proxy configuration. |
| Tailwind CSS, Lucide | Existing sage-green UI, responsive utility styles and icons. | Handwritten component CSS reduces tool dependencies at the cost of changing the styling workflow. |
| Node.js, Express, tsx, dotenv | Express serves compiled JavaScript in production. tsx runs development and tests. | The independent backend has its own compile step. |
| Firebase Web SDK, Authentication and Firestore | Verified identity, browser subscriptions and workspace metadata. | A SQL database and a separate identity provider could support more complex reporting with additional operational work. |
| Firebase Admin SDK | Verify Firebase ID token signature and claims on the backend. | Membership lookup uses the end-user token and Firebase rules. |
| Google Gen AI SDK | Optional server-side incident explanation and connectivity probe. | Rule-based diagnosis is deterministic and requires no model access. |
| AWS SDK for JavaScript | Optional DynamoDB describe/read/write paths. | In-memory state makes a local demo repeatable, with limited restart durability. |
| Node test runner and assert | Exercise the release engine, HTTP middleware and static rules expectations. | Browser/emulator testing adds end-to-end coverage at higher setup cost. |
| Docker, Compose, Terraform and GitHub Actions | Optional packaging, local monitoring, infrastructure definition and CI/CD. | The direct Node workflow needs fewer services for evaluation. |
| Prometheus and Grafana | Optional scrape, dashboard and monitoring stack. | In-app metrics and request records suffice for the isolated demonstration. |

The package manifest also contains build tooling and transitive dependencies. A package appearing in the lockfile is not evidence of an active integration. No independently hosted service is implied by executable V1 and V2 functions.
