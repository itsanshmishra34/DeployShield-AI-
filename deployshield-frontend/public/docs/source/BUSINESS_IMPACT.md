# Controlled business impact

A deterministic, isolated comparison uses 100 sequential purchases per arm. One candidate assignment per ten requests would receive the faulty implementation while it remains active. Both arms use the same cart, release and assignment sequence. Each arm uses fresh in-memory storage. Control and recovery checks are excluded from the customer denominator.

| Arm | Routed purchases | Failed | Passed | Exposed to candidate |
| --- | ---: | ---: | ---: | ---: |
| Rollback disabled | 100 | 10 | 90 | 10 |
| Rollback enabled | 100 | 2 | 98 | 2 |

These are local engine test outcomes. The protected arm obtained three independent recovery orders. The eight fewer failures follow from this workload and policy. They cannot establish production revenue saved or expected customer impact. Re-run Live Experiment Centre to see actual timestamps and export both request sets.
