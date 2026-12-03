# Known limitations and how to close them

| Limitation | Practical consequence | Next piece of engineering evidence |
| --- | --- | --- |
| V1/V2 are in-process handlers | The demo exercises the application router. | Deploy separate test versions and verify traffic on an actual load balancer. |
| Engine, timers, rate limits and session stores live in memory | Restart or eviction loses live decisions. Multiple replicas can disagree. | Add tenant/project-keyed durable state and coordinate workers under concurrent load. |
| Optional evidence adapter restores bounded evidence for a workspace/project | DynamoDB evidence alone cannot restore a complete in-flight release. | Verify partition queries, pagination, replay and multi-tenant recovery before enabling it for real users. |
| Firebase and its providers require an operator project | Public pages run before configuration; private console sign-in needs real settings. | Execute a hosted sign-up and recovery drill with the deployed rules and authorized domain. |
| Account authorization uses an online membership lookup | Firestore availability and latency affect protected requests. | Measure latency and design bounded caching with explicit revocation semantics if needed. |
| External services and release infrastructure depend on credentials | Templates and local adapters alone cannot prove deployed AWS, GitHub OAuth or live AI. | Retain a real workflow run, cloud event, signed-in checkout and post-deploy incident report. |
| Built-in synthetic metrics use a fictional workload | Successful internal tests cannot predict revenue saved or customer P95. | Validate representative journeys and distributions under realistic load. |
| Some console tools are local design or simulation views | Saved pipeline designs, comparison displays and resource-control previews have different durability and effects. | Connect each intended operation to a tested durable backend and label outstanding simulations. |
| AI Studio is a hosted preview | Popup, hostname, package cache and WebSocket behavior may differ. | Verify the intended Studio project itself before judging hosted behavior. |
| Prototype data lifecycle | Account deletion and memory resets do not erase all external copies. | Define retention, operator contacts, deletion jobs and policy review for the intended jurisdiction. |
