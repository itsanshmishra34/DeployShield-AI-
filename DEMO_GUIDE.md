# DeployShield AI — Judge Demonstration Guide

This step-by-step guide walks competition judges and technical evaluators through the complete live demonstration of DeployShield AI V1.5 Automation Edition.

---

## Preparation & Prerequisites
1. Open the live DeployShield AI application in your browser.
2. Click **Sign In** and authenticate using your registered Google account or email/password.
3. Ensure you are in your default workspace (`default-workspace`).

---

## Live Demonstration Sequence

### Step 1: Verify Stable V1 Baseline
- **Action**: Navigate to **ShieldMart & Presentation Mode**.
- **Expected Result**: The sandbox store displays products (Kettle, Lamp, Keyboard, Tumbler) running on Stable V1.
- **What to Observe**: Click **Execute Stable V1 Transaction** to run a successful $49.00 checkout. Notice the green success badge and verified order confirmation.
- **Technical Significance**: Establishes clean baseline transaction health before introducing changes.

### Step 2: Introduce Faulty Candidate V2
- **Action**: Open the **Release Protection Console** or presentation banner and select Candidate V2 fault mode (`Payment Gateway HTTP 502 Error` or `Pricing Order Mismatch`).
- **Expected Result**: Candidate V2 is prepared with injected business transaction failures while infrastructure health probes (`/health`) return HTTP 200 OK.
- **What to Observe**: The canary traffic split indicator shows traffic shifting to Candidate V2 (starting at 10%).

### Step 3: Trigger Automatic Rollback
- **Action**: Execute test transactions against Candidate V2.
- **Expected Result**: Customer checkouts fail with HTTP 502 or payment error invariants.
- **What to Observe**: The **Release Guardian** detects consecutive business failures, automatically halts promotion, and executes an instant rollback to 100% Stable V1 traffic.
- **Technical Significance**: Demonstrates business-aware protection catching regressions that bypass infrastructure liveness pings.

### Step 4: Verify Recovery
- **Action**: Observe the automated recovery probe sequence immediately following rollback.
- **Expected Result**: DeployShield executes 3 consecutive recovery verification checkouts against Stable V1.
- **What to Observe**: All 3 recovery checkouts pass successfully, marking the incident status as `recovered` and recording timestamps.
- **Technical Significance**: Proves that recovery was rigorously verified rather than blindly assumed.

### Step 5: Inspect AI Incident Diagnosis & Evidence
- **Action**: Click on the recorded incident in the **Incidents** or **Presentation Mode** view.
- **Expected Result**: Displays structured incident evidence, failing request IDs, affected business workflows, and Gemini AI diagnosis (with rule-based fallback).
- **What to Observe**: Evaluators can export the incident postmortem report as Markdown or CSV audit evidence.

---
*DeployShield AI V1.5 Demo Guide*
