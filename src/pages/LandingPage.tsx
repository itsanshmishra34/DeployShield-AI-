import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  Presentation,
  Shield,
  XCircle,
} from 'lucide-react';
import { CloudArchitectureDiagram } from '../components/CloudArchitectureDiagram';
import { formatPhaseLabel } from '../lib/format';
import type { AppPageId, PublicPageId, SystemState } from '../types';

interface LandingPageProps {
  state: SystemState | null;
  isAuthenticated: boolean;
  onEnterWorkspace: (page?: AppPageId) => void;
  onNavigatePublic: (page: PublicPageId) => void;
  onOpenPresentation: () => void;
}

const CAPABILITIES = [
  {
    index: '01.',
    title: 'Progressive Canary Routing',
    detail:
      'Start every candidate build at 10% live traffic (configurable via release policy) and advance through measured promotion stages (10% → 25% → 50% → 100%) without blind cutovers.',
    target: 'releases' as AppPageId,
    cta: 'Open Release Center',
  },
  {
    index: '02.',
    title: 'Transaction-Level Truth',
    detail:
      'Shallow /health endpoints still return HTTP 200 OK when payment authorization or pricing math breaks. DeployShield verifies real business checkouts and custom transaction journeys end-to-end.',
    target: 'lab' as AppPageId,
    cta: 'Open Transaction Lab',
  },
  {
    index: '03.',
    title: 'Automatic Rollback & Verified Recovery',
    detail:
      'After consecutive Candidate V2 failures, DeployShield runs a Stable V1 control check, snaps traffic back to 100% V1, and confirms recovery through consecutive passing orders.',
    target: 'incidents' as AppPageId,
    cta: 'Open Incident Center',
  },
  {
    index: '04.',
    title: 'Evidence-Based Incident Diagnosis & Replay',
    detail:
      'Server-side Gemini analysis (with explicit rule-based fallback) correlates real failing request IDs, control checks, and latencies into downloadable postmortem reports and interactive incident replay.',
    target: 'shieldmart' as AppPageId,
    cta: 'Shop in ShieldMart',
  },
];

const FAQS = [
  {
    question: 'Why do traditional /health checks miss critical release failures?',
    answer:
      'Infrastructure health probes only verify that a container process started and responds to a lightweight HTTP GET /health request. They do not execute database writes, payment gateway payload validation, or order total math. A release can report 100% healthy containers while silently failing 100% of customer checkouts.',
  },
  {
    question: 'How does DeployShield prevent false-positive rollbacks during external outages?',
    answer:
      'Before rolling back a candidate release, DeployShield executes a live control transaction against the Stable V1 version. If Stable V1 passes while Candidate V2 fails, the engine confirms a candidate regression and rolls back to 100% V1. If both versions fail, DeployShield escalates a shared dependency incident instead of entering a rollback loop.',
  },
  {
    question: 'Does DeployShield require real customer payment credentials?',
    answer:
      'No. All synthetic probes and transaction tests run against isolated test harnesses (such as the built-in ShieldMart sandbox) or explicitly authorized staging/testing endpoints with SSRF protection and isolated test data.',
  },
  {
    question: 'How is multi-repository architecture structured in V1.4 Professional Edition?',
    answer:
      'DeployShield AI is organized into three independently buildable repositories: deployshield-frontend (React, TypeScript, Vite, Tailwind CSS), deployshield-backend (Node.js, Express, Release Protection Engine, Gemini diagnosis), and deployshield-infrastructure (Terraform, AWS ECS Fargate, ALB, CloudWatch, and Docker Compose).',
  },
];

export function LandingPage({
  state,
  isAuthenticated,
  onEnterWorkspace,
  onNavigatePublic,
  onOpenPresentation,
}: LandingPageProps) {
  const [simStep, setSimStep] = useState<'healthy' | 'canary_fault' | 'auto_rollback'>('canary_fault');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[#E5E8CE] dark:bg-[#111612] text-[#151A16] dark:text-[#EDF0E0] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#354D36]/15 dark:border-[#789575]/20 bg-[#F5F6EC]/95 dark:bg-[#19201A]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => onNavigatePublic('home')}
            className="flex items-center gap-2.5 font-display text-xl font-extrabold tracking-tight whitespace-nowrap shrink-0"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded bg-[#354D36] text-[#F5F6EC]">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>DEPLOYSHIELD AI</span>
            <span className="rounded border border-[#354D36]/30 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#354D36] dark:text-[#A9C7A5]">
              V1.4
            </span>
          </button>

          {/* Zone 2: Concise single-line text nav links (only after authentication) */}
          {isAuthenticated && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#151A16]/75 dark:text-[#EDF0E0]/75">
              <button
                type="button"
                onClick={() => onNavigatePublic('features')}
                className="hover:text-[#151A16] dark:hover:text-[#EDF0E0] transition-colors whitespace-nowrap shrink-0"
              >
                Features
              </button>
              <button
                type="button"
                onClick={() => onNavigatePublic('how-it-works')}
                className="hover:text-[#151A16] dark:hover:text-[#EDF0E0] transition-colors whitespace-nowrap shrink-0"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => onNavigatePublic('architecture')}
                className="hover:text-[#151A16] dark:hover:text-[#EDF0E0] transition-colors whitespace-nowrap shrink-0"
              >
                Architecture
              </button>
              <button
                type="button"
                onClick={() => onNavigatePublic('docs')}
                className="hover:text-[#151A16] dark:hover:text-[#EDF0E0] transition-colors whitespace-nowrap shrink-0"
              >
                Developer Portal
              </button>
              <button
                type="button"
                onClick={() => onNavigatePublic('status')}
                className="hover:text-[#151A16] dark:hover:text-[#EDF0E0] transition-colors whitespace-nowrap shrink-0"
              >
                Status
              </button>
              <button
                type="button"
                onClick={() => onNavigatePublic('changelog')}
                className="hover:text-[#151A16] dark:hover:text-[#EDF0E0] transition-colors whitespace-nowrap shrink-0"
              >
                Changelog
              </button>
            </nav>
          )}

          {/* Zone 3: Auth Actions */}
          <div className="flex items-center gap-2.5 shrink-0">
            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => onNavigatePublic('login')}
                className="hidden sm:inline-flex rounded-md border border-[#354D36]/30 px-3.5 py-2 text-xs sm:text-sm font-medium hover:bg-[#354D36]/10 transition-colors whitespace-nowrap"
              >
                Sign In
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                isAuthenticated ? onEnterWorkspace('overview') : onNavigatePublic('register')
              }
              className="rounded-md bg-[#354D36] px-4 py-2 text-xs sm:text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] transition-colors whitespace-nowrap shrink-0"
            >
              {isAuthenticated ? 'Launch Console' : 'Get Started'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 flex-1">
        {/* Editorial Hero Section */}
        <section className="py-12 sm:py-16 lg:py-20 border-b border-[#354D36]/15 dark:border-[#789575]/20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between gap-8">
              <div className="space-y-5">
                <div className="inline-flex items-center gap-2 text-xs font-mono text-[#354D36] dark:text-[#A9C7A5] tracking-wide">
                  <span className="font-semibold">DEPLOYSHIELD AI V1.4 PROFESSIONAL EDITION</span>
                  <span>·</span>
                  <span>Ship Without Fear.</span>
                </div>

                <h1
                  className="font-display font-extrabold uppercase tracking-tight leading-[0.94]"
                  style={{ fontSize: 'clamp(3.25rem, 7.2vw, 6rem)' }}
                >
                  HEALTHY SERVERS.
                  <br />
                  <span className="text-[#354D36] dark:text-[#A9C7A5]">BROKEN BUSINESS?</span>
                </h1>

                <p className="text-lg sm:text-xl font-medium text-[#151A16] dark:text-[#EDF0E0]">
                  Know that your business works. Not just your servers.
                </p>

                <p className="max-w-xl text-sm sm:text-base leading-relaxed text-[#151A16]/80 dark:text-[#EDF0E0]/80">
                  Liveness probes pass while faulty checkouts silently drop revenue. DeployShield
                  routes real business transactions across Stable V1 and Candidate V2 inside
                  isolated team workspaces, catches broken business logic in flight, restores 100%
                  stable traffic automatically, and verifies recovery before closing the incident.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() =>
                    isAuthenticated ? onEnterWorkspace('overview') : onNavigatePublic('register')
                  }
                  className="inline-flex items-center gap-2 rounded-md bg-[#354D36] px-5 py-3 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] transition-colors whitespace-nowrap"
                >
                  <span>{isAuthenticated ? 'Enter Operations Console' : 'Create Account'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    isAuthenticated ? onOpenPresentation() : onNavigatePublic('login')
                  }
                  className="inline-flex items-center gap-2 rounded-md border border-[#354D36]/30 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] px-5 py-3 text-sm font-medium hover:bg-[#354D36]/8 transition-colors whitespace-nowrap"
                >
                  <Presentation className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" aria-hidden="true" />
                  <span>{isAuthenticated ? 'Launch Presentation Mode V2' : 'Sign In to Workspace'}</span>
                </button>
              </div>
            </div>

            {/* Interactive Release Protection Visualization */}
            <div className="lg:col-span-5 rounded-lg border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-6 sm:p-7 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#354D36]/12 dark:border-[#789575]/20">
                  <span className="font-display text-lg font-bold uppercase tracking-tight">
                    Interactive Protection Visualizer
                  </span>
                  <span className="font-mono text-xs text-[#354D36] dark:text-[#A9C7A5]">
                    {state ? formatPhaseLabel(state.phase) : 'Live Engine'}
                  </span>
                </div>

                {/* Interactive state selector */}
                <div className="grid grid-cols-3 gap-1.5 rounded-md bg-[#E5E8CE]/70 dark:bg-[#111612] p-1 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => setSimStep('healthy')}
                    className={`rounded py-1.5 px-2 transition-colors ${
                      simStep === 'healthy'
                        ? 'bg-[#354D36] text-[#F5F6EC] font-semibold'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    1. Healthy V1
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimStep('canary_fault')}
                    className={`rounded py-1.5 px-2 transition-colors ${
                      simStep === 'canary_fault'
                        ? 'bg-[#B94B49] text-[#F5F6EC] font-semibold'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    2. V2 Regression
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimStep('auto_rollback')}
                    className={`rounded py-1.5 px-2 transition-colors ${
                      simStep === 'auto_rollback'
                        ? 'bg-[#354D36] text-[#F5F6EC] font-semibold'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    3. Auto-Rollback
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs opacity-70">
                    <span>Traffic Allocation</span>
                    <span className="font-mono tabular-nums font-medium opacity-100">
                      {simStep === 'canary_fault' ? 'V1 90% / V2 10%' : 'V1 100% / V2 0%'}
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-sm bg-[#E5E8CE] dark:bg-[#111612] flex">
                    <div
                      className="h-full bg-[#354D36] transition-all duration-300"
                      style={{ width: simStep === 'canary_fault' ? '90%' : '100%' }}
                    />
                    <div
                      className="h-full bg-[#B94B49] transition-all duration-300"
                      style={{ width: simStep === 'canary_fault' ? '10%' : '0%' }}
                    />
                  </div>
                </div>

                <div className="rounded-md border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#E5E8CE]/45 dark:bg-[#111612] p-4 space-y-2.5 text-xs font-mono">
                  <div className="flex items-center justify-between">
                    <span className="opacity-70">GET /api/v2/health</span>
                    <span className="text-[#354D36] dark:text-[#A9C7A5] font-semibold">
                      HTTP 200 OK (Liveness Green)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="opacity-70">POST /api/checkout</span>
                    {simStep === 'canary_fault' ? (
                      <span className="text-[#B94B49] font-semibold">
                        HTTP 502 PAYMENT_GATEWAY_REJECTED
                      </span>
                    ) : (
                      <span className="text-[#354D36] dark:text-[#A9C7A5] font-semibold">
                        HTTP 201 ORDER_VERIFIED
                      </span>
                    )}
                  </div>
                  <div className="pt-2 border-t border-[#354D36]/10 text-[11px] font-sans leading-relaxed opacity-85">
                    {simStep === 'healthy' &&
                      'Baseline Stable V1 processes 100% of customer checkouts with verified order persistence.'}
                    {simStep === 'canary_fault' &&
                      'Candidate V2 passes shallow container health checks (HTTP 200), but real customer checkout transactions fail.'}
                    {simStep === 'auto_rollback' &&
                      'DeployShield verifies Stable V1 control checkout, snaps routing back to 100% V1, and runs 3 recovery checks.'}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 pt-2 border-t border-[#354D36]/12 dark:border-[#789575]/20">
                  <div>
                    <dt className="text-xs opacity-60">Canary Stages</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      10% → 25% → 50% → 100%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs opacity-60">Recovery Gate</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#354D36] dark:text-[#A9C7A5]">
                      {state ? state.policy.recoveryChecksRequired : 3} Passing V1 Orders
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="pt-4 border-t border-[#354D36]/12 dark:border-[#789575]/20 flex items-center justify-between gap-3 text-xs">
                <span className="opacity-70">
                  Deterministic Engine · Verified Firebase Auth
                </span>
                <button
                  type="button"
                  onClick={() =>
                    isAuthenticated ? onOpenPresentation() : onNavigatePublic('register')
                  }
                  className="inline-flex items-center gap-1 font-medium text-[#354D36] dark:text-[#A9C7A5] hover:underline whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAuthenticated ? 'Run Live Demo' : 'Sign Up to Run Demo'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Problem vs Solution Comparison Section */}
        <section className="py-12 sm:py-16 border-b border-[#354D36]/15 dark:border-[#789575]/20 space-y-8">
          <div className="space-y-2">
            <div className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
              Problem & Solution Comparison
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight">
              Why Shallow Health Checks Fail Production
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <article className="rounded-lg border border-[#B94B49]/35 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold uppercase text-[#B94B49]">
                  Traditional Infrastructure Monitoring
                </span>
                <XCircle className="h-5 w-5 text-[#B94B49]" aria-hidden="true" />
              </div>
              <h3 className="font-display text-2xl font-bold uppercase tracking-tight">
                Green Servers, Silent Revenue Loss
              </h3>
              <ul className="space-y-2.5 text-sm text-[#151A16]/80 dark:text-[#EDF0E0]/80">
                <li className="flex items-start gap-2">
                  <span className="text-[#B94B49] font-mono">×</span>
                  <span>Relies on shallow HTTP 200 `/health` pings and CPU/memory metrics.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#B94B49] font-mono">×</span>
                  <span>Misses broken checkout totals, payment payload regressions, and missing database writes.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#B94B49] font-mono">×</span>
                  <span>Promotes faulty canary builds on blind timers while customers hit errors.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#B94B49] font-mono">×</span>
                  <span>Manual rollback leaves operators guessing whether the system truly recovered.</span>
                </li>
              </ul>
            </article>

            <article className="rounded-lg border border-[#354D36]/30 dark:border-[#789575]/35 bg-[#F5F6EC] dark:bg-[#19201A] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                  DeployShield AI V1.4 Protection
                </span>
                <CheckCircle2 className="h-5 w-5 text-[#354D36] dark:text-[#A9C7A5]" aria-hidden="true" />
              </div>
              <h3 className="font-display text-2xl font-bold uppercase tracking-tight">
                Business-Aware Release Verification
              </h3>
              <ul className="space-y-2.5 text-sm text-[#151A16]/80 dark:text-[#EDF0E0]/80">
                <li className="flex items-start gap-2">
                  <span className="text-[#354D36] dark:text-[#A9C7A5] font-mono">✓</span>
                  <span>Executes multi-step business transactions and validates HTTP status, schema, and order math.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#354D36] dark:text-[#A9C7A5] font-mono">✓</span>
                  <span>Verifies a Stable V1 control transaction before triggering automatic rollback to 100% V1.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#354D36] dark:text-[#A9C7A5] font-mono">✓</span>
                  <span>Requires 3 consecutive passing Stable V1 transactions to verify recovery.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#354D36] dark:text-[#A9C7A5] font-mono">✓</span>
                  <span>Records forensic incident timelines for interactive replay and AI root-cause diagnosis.</span>
                </li>
              </ul>
            </article>
          </div>
        </section>

        {/* Mechanism / Capabilities Editorial Grid */}
        <section className="py-12 sm:py-16 border-b border-[#354D36]/15 dark:border-[#789575]/20 space-y-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Release Safety Architecture
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
                Four Guardrails Between Code & Revenue
              </h2>
            </div>
            <p className="text-sm opacity-70 max-w-md">
              Every guardrail runs on authenticated, workspace-isolated server endpoints and records
              real timestamps, latencies, and verification evidence.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            {CAPABILITIES.map((cap, idx) => (
              <article
                key={cap.index}
                className={`rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-6 flex flex-col justify-between gap-6 ${
                  idx === 0 || idx === 3 ? 'md:col-span-7' : 'md:col-span-5'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="font-mono text-xs font-semibold text-[#354D36] dark:text-[#A9C7A5]">
                    {cap.index}
                  </div>
                  <h3 className="font-display text-2xl font-bold uppercase tracking-tight">
                    {cap.title}
                  </h3>
                  <p className="text-sm leading-relaxed opacity-75">{cap.detail}</p>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() =>
                      isAuthenticated ? onEnterWorkspace(cap.target) : onNavigatePublic('login')
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#354D36] dark:text-[#A9C7A5] hover:underline whitespace-nowrap"
                  >
                    <span>{cap.cta}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* AWS Cloud-Native & Multi-Repository Architecture Overview */}
        <section className="py-12 sm:py-16 border-b border-[#354D36]/15 dark:border-[#789575]/20 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
                Cloud-Native Topology & Independent Multi-Repository Design
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1">
                AWS Architecture & Repository Separation
              </h2>
            </div>
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => onNavigatePublic('architecture')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#354D36] dark:text-[#A9C7A5] hover:underline"
              >
                <span>Explore Full Architecture Specification</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-2">
              <div className="font-mono text-xs font-semibold text-[#354D36] dark:text-[#A9C7A5]">
                REPO 01 · deployshield-frontend
              </div>
              <h3 className="font-display text-xl font-bold uppercase">React + Vite + Tailwind</h3>
              <p className="text-xs leading-relaxed opacity-75">
                Independently deployable SPA with Firebase Authentication client, editorial sage-green design system, Incident Replay, and configurable API base URL.
              </p>
            </div>
            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-2">
              <div className="font-mono text-xs font-semibold text-[#354D36] dark:text-[#A9C7A5]">
                REPO 02 · deployshield-backend
              </div>
              <h3 className="font-display text-xl font-bold uppercase">Node.js + Express Engine</h3>
              <p className="text-xs leading-relaxed opacity-75">
                Stateless/DynamoDB-backed REST API running the deterministic ReleaseProtectionEngine, Firebase JWT verification, GitHub webhook HMAC verifier, and Gemini diagnosis service.
              </p>
            </div>
            <div className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-5 space-y-2">
              <div className="font-mono text-xs font-semibold text-[#354D36] dark:text-[#A9C7A5]">
                REPO 03 · deployshield-infrastructure
              </div>
              <h3 className="font-display text-xl font-bold uppercase">Terraform + ECS Fargate</h3>
              <p className="text-xs leading-relaxed opacity-75">
                Modular Terraform IaC for Amazon ECS Fargate, ECR, Application Load Balancer weighted target groups, CloudWatch alarms, IAM OIDC roles, and Docker Compose.
              </p>
            </div>
          </div>

          {state && (
            <div className="pt-4">
              <CloudArchitectureDiagram state={state} />
            </div>
          )}
        </section>

        {/* Frequently Asked Questions */}
        <section className="py-12 sm:py-16 space-y-8">
          <div className="space-y-2">
            <div className="text-xs font-mono text-[#354D36] dark:text-[#A9C7A5]">
              Technical FAQ
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={faq.question}
                  className="rounded-lg border border-[#354D36]/15 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 p-5 text-left font-display text-lg font-bold uppercase tracking-tight"
                  >
                    <span>{faq.question}</span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-[#354D36]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-[#354D36]" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 pt-1 text-sm leading-relaxed text-[#151A16]/80 dark:text-[#EDF0E0]/80 border-t border-[#354D36]/10">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Section 21: Professional 4-Column Footer */}
      <footer className="border-t border-[#354D36]/15 dark:border-[#789575]/20 bg-[#F5F6EC]/85 dark:bg-[#19201A]/85">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 py-12 space-y-8">
          {isAuthenticated ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-8 text-xs">
              <div className="col-span-2 sm:col-span-4 lg:col-span-1 space-y-2.5">
                <div className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight">
                  <span className="flex h-6 w-6 items-center justify-center rounded bg-[#354D36] text-[#F5F6EC]">
                    <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span>DEPLOYSHIELD AI</span>
                </div>
                <p className="text-[#151A16]/70 dark:text-[#EDF0E0]/70 leading-relaxed">
                  Version V1.4 Professional Edition. Business-aware cloud-native release protection and automated rollback verification.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                  Product
                </div>
                <ul className="space-y-2 text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('features')} className="hover:underline">
                      Features
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('how-it-works')} className="hover:underline">
                      How It Works
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('architecture')} className="hover:underline">
                      Architecture
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('changelog')} className="hover:underline">
                      Changelog
                    </button>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                  Developers
                </div>
                <ul className="space-y-2 text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('docs')} className="hover:underline">
                      Documentation
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('api-reference')} className="hover:underline">
                      API Reference
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('github-guide')} className="hover:underline">
                      GitHub Integration
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('aws-setup')} className="hover:underline">
                      AWS Setup
                    </button>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                  Company
                </div>
                <ul className="space-y-2 text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('about')} className="hover:underline">
                      About Us
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('contact')} className="hover:underline">
                      Contact & Support
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('status')} className="hover:underline">
                      System Status
                    </button>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <div className="font-mono font-semibold uppercase text-[#354D36] dark:text-[#A9C7A5]">
                  Legal
                </div>
                <ul className="space-y-2 text-[#151A16]/75 dark:text-[#EDF0E0]/75">
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('privacy')} className="hover:underline">
                      Privacy Policy
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('terms')} className="hover:underline">
                      Terms and Conditions
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('acceptable-use')} className="hover:underline">
                      Acceptable Use Policy
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigatePublic('data-preferences')} className="hover:underline">
                      Data Preferences
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight">
                  <span className="flex h-6 w-6 items-center justify-center rounded bg-[#354D36] text-[#F5F6EC]">
                    <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span>DEPLOYSHIELD AI</span>
                </div>
                <p className="text-[#151A16]/70 dark:text-[#EDF0E0]/70 leading-relaxed max-w-md">
                  Sign in or create an account to access the release protection console, live presentation mode, and full workspace documentation.
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigatePublic('login')}
                  className="rounded-md border border-[#354D36]/30 px-3.5 py-2 font-medium hover:bg-[#354D36]/10 transition-colors"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onNavigatePublic('register')}
                  className="rounded-md bg-[#354D36] px-4 py-2 font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] transition-colors"
                >
                  Create Account
                </button>
              </div>
            </div>
          )}

          <div className="pt-6 border-t border-[#354D36]/12 dark:border-[#789575]/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-[#151A16]/65 dark:text-[#EDF0E0]/65">
            <span>DeployShield AI V1.4 Professional Edition — Ship Without Fear.</span>
            <span>Functional Cloud-Native Release Protection Prototype</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
