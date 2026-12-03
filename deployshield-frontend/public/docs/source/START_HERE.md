# Start here · Judges’ evaluation guide

**Business transaction protection.** DeployShield runs a checkout against a new software version, checks the resulting order and uses that evidence to decide whether the release should continue.

## The thirty-second pitch

A store can return HTTP 200 from its health endpoint while its payment flow rejects every order. DeployShield puts a small share of its built-in ShieldMart traffic on a candidate, runs the customer journey and records each result. Two consecutive candidate failures trigger a checkout on the stable version under the default policy. If that control succeeds, the router returns traffic to stable. The incident closes as recovered only after three more verified checkouts. The optional AI explanation comes after the traffic decision.

## A three-minute evaluation

| Time | Action | Evidence to inspect |
| --- | --- | --- |
| 0:00–0:40 | In an isolated, initialized ShieldMart workspace, open **Presentation Mode** and choose **Start Live Demo**. The drill resets the selected engine. | The first stage establishes a passing stable checkout and a verified order. |
| 0:40–1:30 | Follow the candidate into its canary stage. | V2 health returns 200. The V2 checkout ledger records the failures and a separate V1 control request. |
| 1:30–2:20 | Inspect the traffic split and recovery ledger. | V1 reaches 100%, V2 reaches 0%. Read the individual recovery request IDs and timestamps. |
| 2:20–3:00 | Open the incident or download its report. | Compare the stored evidence with the diagnosis source. The fallback label identifies a local explanation. |

Account registration, email delivery, project setup and dependency installation sit outside this walkthrough. Without a configured Firebase project, the public manual and automated tests are available immediately.

## Run it

Install and run the frontend and backend independently using [Installation](INSTALLATION.md). Open the frontend on port 5173, visit /evaluate or /docs/, then sign in to the isolated workspace for Presentation Mode. The public reading package contains no credentials. The downloadable version is a release candidate. No hosted demo has been verified.

## Follow the evidence

[Live demonstration](DEMO_GUIDE.md) · [Architecture](ARCHITECTURE.md) · [Innovation](INNOVATION.md) · [Test results](TEST_RESULTS.md) · [Known limitations](KNOWN_LIMITATIONS.md) · [Competition submission](COMPETITION_SUBMISSION.md). The [README](README.md) indexes the full evaluation package.
