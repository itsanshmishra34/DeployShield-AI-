# Release decisions from verified checkout evidence

## From a version pair to an incident

| Stage | Implemented action | Decision evidence |
| --- | --- | --- |
| 1. Select | A project stores version labels and environment. The built-in engine already implements V1 and V2. | Version labels alone do not deploy an external binary. |
| 2. Baseline | Execute V1 checkout, calculate expected line totals and verify the recorded order. | A successful purchase supplies a control against which to interpret failures. |
| 3. Canary | Deploy V2 in the isolated engine. | The initial policy allocates 10% to V2. |
| 4. Route | Automatic checkout selects a version by traffic weight. Pinned synthetic probes can deliberately exercise V2. | Sampling can vary in a short run. Pinned probes provide repeatable evidence. |
| 5. Measure | Record version, endpoint, HTTP outcome, latency and order verification. | Request IDs link results to incidents. |
| 6. Evaluate | Track consecutive failures and promotion gates. | A successful intervening candidate checkout resets its failure streak. |
| 7. Control | Verify V1 after the threshold is reached. | A shared dependency failure leads to escalation under the default policy. |
| 8. Restore | Apply the internal router’s 100/0 stable split. | The rollback history records the change. |
| 9. Verify | Route recovery transactions through the new split. | Three consecutive passing V1 checkouts complete default recovery. |
| 10. Preserve | Retain incident evidence, control and recovery records and export the report. | Durable here means retained with the incident while its backing store is available. |
| 11. Explain | Run a requested diagnosis with Gemini or a labelled fallback. | Diagnosis source, fallback notice and evidence can be reviewed separately. |


```mermaid
flowchart TD
  C["Candidate checkout"] --> R{"Checkout valid?"}
  R -->|Yes| P["Record success and evaluate promotion"]
  R -->|No| F{"Failure streak reaches threshold?"}
  F -->|No| C
  F -->|Yes| S{"Stable control passes?"}
  S -->|No| E["Escalate shared failure"]
  S -->|Yes| B["Restore stable traffic"]
  B --> V["Verify recovery purchases"]
```
