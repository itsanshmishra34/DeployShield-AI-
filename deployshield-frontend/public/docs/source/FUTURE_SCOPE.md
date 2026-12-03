# Roadmap and acceptance criteria

These milestones describe proposed work. The order reflects dependencies in the engineering design.

| Priority | Proposed work | Acceptance evidence |
| --- | --- | --- |
| 1 | Harden tenant-aware storage, replay and authorization. | Independent tenant fixtures, restart coverage, retention tests and review of live IAM/rules. |
| 2 | Run isolated stable and candidate application services on AWS. | Two distinct target groups, recorded cloud-side weights and an external post-rollback purchase. |
| 3 | Coordinate distributed workers and durable release decisions. | Concurrent retries produce one idempotent decision and one recovery sequence under worker failover. |
| 4 | Extend safe transaction templates and observability. | A second business journey with a verified invariant, trace-to-incident correlation and load-test evidence. |
| 5 | Integrate additional CI/CD systems and Kubernetes rollout controllers. | A complete approved release on a second runtime with rollback evidence. |
| 6 | Evaluate multi-region traffic and a scoped incident knowledge base. | Region-loss exercise, verified cross-region recovery, tenant-bound retrieval and a measured diagnosis evaluation. |

A production pilot would also need operational ownership, backup/restore drills, independent security assessment and a cost baseline. Candidate outcomes should be measured against actual incidents before making customer or revenue claims.
