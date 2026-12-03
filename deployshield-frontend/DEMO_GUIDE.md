# Live demonstration · From a green probe to a verified recovery

Use a dedicated staging project and synthetic shopper information. **Start Live Demo** resets the selected project’s in-process engine. Start with a verified account that can edit releases. Account setup time varies.

| Step | Operator action | Expected result and judge observation | Why it matters |
| --- | --- | --- | --- |
| 1 | Sign in or register and verify your email. | The console opens for a verified workspace member. | Establishes the identity controlling the drill. |
| 2 | Open the protection console. | Workspace and project selectors identify the scope. | Prevents running the drill in another project. |
| 3 | Select the isolated ShieldMart project. | The project displays its V1/V2 labels. | Uses the sample commerce implementations. |
| 4 | Open Presentation Mode and start the live demo. | The initial stage records stable health. | Establishes a repeatable starting point. |
| 5 | Inspect the baseline checkout. | V1 creates a verified order and records its ID. | Proves the baseline can sell a product. |
| 6 | Follow deployment of V2 with the payment fault. | V2 runs the deliberately faulty checkout. | Isolates a known regression. |
| 7 | Inspect traffic after deploying. | Stable 90%, candidate 10% with the default policy. | Bounds initial exposure within the router. |
| 8 | Compare V1 and V2 health probes. | Both return a passing 200 health metric. | Demonstrates the blind spot in liveness. |
| 9 | Observe candidate purchase attempts. | Separate, pinned V2 request IDs appear. | Makes the failing path repeatable. |
| 10 | Expand the failed requests. | The payment fault produces a failed business outcome; an alternative drill uses an incorrect order total. | Tests the purchase contract. |
| 11 | Follow the automatic rollback. | The second consecutive failure triggers a successful V1 control and a routing change. | Tests the release-specific decision. |
| 12 | Inspect the traffic weights. | Stable is 100%, candidate is 0%. | Establishes where new automatic traffic goes. |
| 13 | Check the recovery ledger. | Three passing routed V1 purchases have distinct evidence. | Establishes recovery after the routing change. |
| 14 | Open the incident. | It retains failed request IDs, control, recovery checks and timestamps. | Auditors can follow the sequence. |
| 15 | Read diagnosis source and download the report. | Gemini or the labelled deterministic fallback is visible. Markdown and JSON downloads are available in Incident Center. | Separates explanation from the policy decision. |

## When the demonstration stops

A setup message at sign-in means the web project is missing settings. A Firestore permission message warrants checking the selected database, verified identity and published rules. A 403 on a release action warrants checking membership, role and any approval requirement. A model outage leaves the local diagnosis available. If external identity is unavailable during evaluation, `npm test` exercises the deterministic drill offline after installation. Use [Test results](TEST_RESULTS.md) to distinguish that evidence from a browser demonstration.
