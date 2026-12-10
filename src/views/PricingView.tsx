import React, { useEffect, useState } from 'react';
import { Check, Info, ArrowRight } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { fetchPublicIntegrationConfig } from '../lib/analytics';
import type { AppRoute } from './LandingView';

interface PricingViewProps {
  onNavigate: (route: AppRoute) => void;
}

interface PlanTier {
  name: string;
  tagline: string;
  monthlyUsd: number | null;
  annualUsd: number | null;
  highlighted?: boolean;
  ctaLabel: string;
  features: string[];
}

const PLANS: PlanTier[] = [
  {
    name: 'Free',
    tagline: 'Essential decimal-safe calculators and public tools for individuals.',
    monthlyUsd: 0,
    annualUsd: 0,
    ctaLabel: 'Start with Google',
    features: [
      'All 24 financial & business calculators',
      '35+ ISO 4217 global currencies (ECB feed)',
      'Step-by-step formulas & CSV/JSON export',
      'Up to 10 saved calculations in cloud history',
      'Light & dark Swiss-institutional themes',
    ],
  },
  {
    name: 'Pro',
    tagline: 'For founders, analysts, and financial controllers modelling business health.',
    monthlyUsd: 29,
    annualUsd: 24,
    ctaLabel: 'Open Workspace',
    features: [
      'Everything in Free, unlimited saved history',
      'Financial Intelligence Workspace (13 ratios)',
      'Threshold problem detector & 10-point plans',
      'Interactive Baseline vs. Scenario modeller',
      'Branded PDF & multi-sheet Excel reports',
      'CalcuAudit Intelligence AI explanations',
    ],
  },
  {
    name: 'Professional',
    tagline: 'Full ISA & IFRS Audit Suite for solo practitioners and audit managers.',
    monthlyUsd: 89,
    annualUsd: 74,
    highlighted: true,
    ctaLabel: 'Launch Audit Suite',
    features: [
      'Everything in Pro plus full Audit Suite (A–O)',
      'ISA 320 materiality & Trial Balance engine',
      'ISA 240 journal testing & ISA 530 sampling',
      'IFRS 9 ECL, IAS 2 NRV, IAS 16 depreciation',
      'Document Intelligence traceable extraction',
      'All 22 unified audit & financial reports',
    ],
  },
  {
    name: 'Team / Enterprise',
    tagline: 'Multi-auditor firms requiring segregation of duties and dedicated deployment.',
    monthlyUsd: null,
    annualUsd: null,
    ctaLabel: 'View Account & API',
    features: [
      'Unlimited clients, engagements & team roles',
      'Preparer != Reviewer server completion gate',
      'Immutable audit trail & scoped API keys',
      'Dedicated encrypted document & evidence vault',
      'Custom accounting framework mappings',
      'Dedicated onboarding & compliance support',
    ],
  },
];

export function PricingView({ onNavigate }: PricingViewProps) {
  const { user, signInWithGoogle, isAuthorizedWorkspace } = useWorkspace();
  const [billing, setBilling] = useState<'monthly' | 'annual'>('annual');
  const [paymentStatus, setPaymentStatus] = useState<{ enabled: boolean; detail: string }>({
    enabled: false,
    detail: 'Disabled (PAYMENT_PROVIDER_SECRET not configured — optional; all workspace tools remain accessible).',
  });

  useEffect(() => {
    let active = true;
    void fetchPublicIntegrationConfig().then((cfg) => {
      if (active) setPaymentStatus(cfg.payments);
    });
    return () => {
      active = false;
    };
  }, []);

  const handlePlanAction = (planName: string) => {
    if (planName === 'Team / Enterprise') {
      onNavigate('account');
      return;
    }
    if (isAuthorizedWorkspace) {
      onNavigate(planName === 'Professional' ? 'audit' : 'dashboard');
      return;
    }
    void signInWithGoogle();
  };

  return (
    <div className="max-w-6xl mx-auto py-8 px-4 sm:px-6 space-y-10">
      <div className="text-center max-w-2xl mx-auto">
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-900 dark:text-blue-400">
          Transparent SaaS Entitlements
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white mt-2">
          Built for independent analysts and audit practices
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-3 leading-relaxed">
          Start free with all 24 calculators and global currency support. Upgrade when your practice needs full ISA/IFRS audit workflows, evidence extraction, and team sign-off controls.
        </p>

        {/* Billing Toggle */}
        <div className="mt-6 inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setBilling('monthly')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              billing === 'monthly'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBilling('annual')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              billing === 'annual'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Annual (Save 17%)
          </button>
        </div>
      </div>

      {/* Honest Billing Configuration Notice */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-400">
        <Info className="w-4 h-4 text-blue-900 dark:text-blue-400 shrink-0 mt-0.5" />
        <p>
          <strong className="text-slate-900 dark:text-slate-100">Billing Integration Status:</strong>{' '}
          {paymentStatus.enabled
            ? `${paymentStatus.detail} All financial engines, 24 calculators, and Professional Audit Suite workflows remain accessible.`
            : `${paymentStatus.detail} No card is collected or charged in development/preview, and all financial engines, 24 calculators, and Professional Audit Suite workflows are accessible via Google Sign-In or Interactive Sandbox.`}
        </p>
      </div>

      {/* Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {PLANS.map((plan) => {
          const price = billing === 'annual' ? plan.annualUsd : plan.monthlyUsd;
          return (
            <div
              key={plan.name}
              className={`rounded-xl p-6 flex flex-col justify-between border ${
                plan.highlighted
                  ? 'bg-slate-900 text-white border-slate-900 dark:border-blue-500'
                  : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-slate-200 dark:border-slate-800'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold">{plan.name}</h2>
                  {plan.highlighted && (
                    <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-600 text-white">
                      Audit Suite
                    </span>
                  )}
                </div>
                <p
                  className={`text-xs mt-2 leading-relaxed ${
                    plan.highlighted ? 'text-slate-300' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {plan.tagline}
                </p>

                <div className="mt-5 pb-5 border-b border-slate-200/20">
                  {price === null ? (
                    <p className="text-3xl font-bold tracking-tight">Custom</p>
                  ) : (
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold font-mono tabular-nums">${price}</span>
                      <span
                        className={`text-xs ${
                          plan.highlighted ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        / seat / month
                      </span>
                    </div>
                  )}
                </div>

                <ul className="mt-5 space-y-2.5 text-xs">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          plan.highlighted ? 'text-blue-400' : 'text-blue-900 dark:text-blue-400'
                        }`}
                      />
                      <span className={plan.highlighted ? 'text-slate-200' : 'text-slate-700 dark:text-slate-300'}>
                        {feat}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => handlePlanAction(plan.name)}
                className={`mt-6 w-full h-10 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  plan.highlighted
                    ? 'bg-white text-slate-900 hover:bg-slate-100'
                    : 'bg-blue-900 hover:bg-blue-800 text-white'
                }`}
              >
                {user && plan.name === 'Free' ? 'Open Workspace' : plan.ctaLabel}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
