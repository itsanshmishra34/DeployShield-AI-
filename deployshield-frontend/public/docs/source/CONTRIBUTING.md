# Contributing to DeployShield

## Make a focused change

Start from the combined root unless maintaining a published component independently. Install the locked dependencies. Use a short branch such as `fix/checkout-total`, keep server request/response contracts in sync with the TypeScript client and write a regression assertion for a changed release decision. Make the smallest change that preserves the normal sign-in and workspace boundaries.

## Review and test

```bash
npm ci
npm run lint
npm test
npm run build
```

For changes to Firestore, verify permission boundaries and onboarding against an emulator and check both the default and any supported named-database settings. For UI changes, test keyboard use, a narrow viewport and direct navigation. For docs, update the Markdown source, rebuild the reading centre and check links and evidence. If publishing split components, refresh their source copies and test each in a clean folder.

Submit a pull request with a verb-led commit message, the affected flow, previous behavior, observed result, tests executed and any cloud checks still pending. Use test identities and redact secrets and personal data from logs. For a suspected vulnerability, contact the repository or instance owner privately with affected versions and a description of the impact. No designated security inbox was supplied.
