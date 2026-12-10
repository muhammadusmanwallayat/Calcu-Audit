import React from 'react';
import { ShieldCheck, Mail, FileText, Cookie, AlertTriangle, Info } from 'lucide-react';
import { STANDING_ANALYTICAL_DISCLAIMER } from '../engines/unifiedAuditEngine';

export type LegalPageId =
  | 'about'
  | 'contact'
  | 'privacy-policy'
  | 'terms'
  | 'cookie-policy'
  | 'disclaimer';

interface LegalPagesViewProps {
  page: LegalPageId;
  onNavigateLegal: (page: LegalPageId) => void;
}

const LEGAL_NAV: { id: LegalPageId; label: string }[] = [
  { id: 'about', label: 'About CalcuAudit' },
  { id: 'contact', label: 'Contact' },
  { id: 'privacy-policy', label: 'Privacy Policy' },
  { id: 'terms', label: 'Terms of Service' },
  { id: 'cookie-policy', label: 'Cookie Policy' },
  { id: 'disclaimer', label: 'Disclaimer' },
];

export const LegalPagesView: React.FC<LegalPagesViewProps> = ({ page, onNavigateLegal }) => {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <nav aria-label="Legal & Compliance Pages" className="mb-6 flex flex-wrap gap-2">
        {LEGAL_NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigateLegal(item.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              page === item.id
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        {page === 'about' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2 text-emerald-700">
              <Info className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-wider">About CalcuAudit</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900">
              CalcuAudit — Financial Intelligence. Professional Audit. Clear Decisions.
            </h1>
            <p className="text-sm leading-7 text-slate-700">
              CalcuAudit is a browser-first financial health analysis, statutory audit automation, and covenant testing
              workbench built for chartered accountants, external auditors, corporate controllers, CFOs, and credit
              analysts. Every core calculation—from ISA 320 materiality and IFRS 9 / ASC 326 expected credit loss
              matrices to per-basis IAS 1.74 debt reclassification, balanced double-entry AJEs, and financial ratios—runs
              deterministically in your browser using arbitrary-precision Decimal.js arithmetic.
            </p>
            <h2 className="text-xl font-bold text-slate-900">Our Engineering &amp; Accounting Principles</h2>
            <ul className="list-disc space-y-2 pl-5 text-sm leading-7 text-slate-700">
              <li>
                <strong>Single Source of Truth:</strong> Every screen, chart, Fixed Audit Package, and Financial Health
                PDF reads from one deterministic calculation engine with zero hidden plugs or duplicated formulas.
              </li>
              <li>
                <strong>Universal Multi-Framework Coverage:</strong> Supports IFRS + ISA (IAASB), US GAAP + AICPA /
                PCAOB, and UK GAAP (FRS 102) + ISA (UK) with accurate standard citations per jurisdiction.
              </li>
              <li>
                <strong>Privacy-First Local Processing:</strong> Uploaded Trial Balances (CSV/Excel) and deterministic
                audit computations run directly inside your browser session without selling or sharing financial data.
              </li>
            </ul>
          </div>
        )}

        {page === 'contact' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2 text-emerald-700">
              <Mail className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-wider">Contact Us</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900">Contact CalcuAudit</h1>
            <p className="text-sm leading-7 text-slate-700">
              Have a question about multi-framework standards mapping, enterprise deployment, technical bug reports, or
              privacy compliance? Reach our team using the channels below.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                <h2 className="text-sm font-bold text-slate-900">Technical &amp; Audit Support</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Email: <span className="font-mono font-semibold text-slate-900">support@[YOUR-DOMAIN]</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">Response target: 1–2 business days.</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                <h2 className="text-sm font-bold text-slate-900">Privacy, GDPR &amp; Legal Inquiries</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Email: <span className="font-mono font-semibold text-slate-900">privacy@[YOUR-DOMAIN]</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">Data access, deletion, and consent requests.</p>
              </div>
            </div>
          </div>
        )}

        {page === 'privacy-policy' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-wider">Privacy Policy</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900">Privacy Policy (GDPR, UK GDPR &amp; CCPA)</h1>
            <p className="text-xs text-slate-500">Last updated: March 2026</p>
            <h2 className="text-lg font-bold text-slate-900">1. Local Browser Processing of Financial Files</h2>
            <p className="text-sm leading-7 text-slate-700">
              All deterministic accounting calculations, Trial Balance reconciliations, AJE/SUD schedules, ratio models,
              and PDF/Excel exports execute locally inside your web browser. Uploaded CSV/Excel trial balances remain
              within your browser session unless you explicitly choose to invoke optional server-assisted multimodal PDF
              table extraction or sign in to save workspaces to your account. We NEVER sell, rent, or transmit uploaded
              financial statements to advertising networks.
            </p>
            <h2 className="text-lg font-bold text-slate-900">2. Optional Analytics &amp; Advertising (Google Consent Mode v2)</h2>
            <p className="text-sm leading-7 text-slate-700">
              By default, optional analytics (Google Analytics 4) and advertising storage (Google AdSense) are set to{' '}
              <code>denied</code> under Google Consent Mode v2 until you grant explicit consent via our consent banner.
              Visitors in the EEA, UK, and Switzerland can accept, reject, or customize cookie categories at any time.
            </p>
            <h2 className="text-lg font-bold text-slate-900">3. Your Data Rights</h2>
            <p className="text-sm leading-7 text-slate-700">
              You have the right to access, export, correct, or delete any account data stored via CalcuAudit, withdraw
              cookie consent at any time by clearing browser storage or revisiting consent settings, and lodge a
              complaint with your local supervisory authority. Contact <code>privacy@[YOUR-DOMAIN]</code> for requests.
            </p>
          </div>
        )}

        {page === 'terms' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2 text-emerald-700">
              <FileText className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-wider">Terms of Service</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900">Terms of Service</h1>
            <p className="text-xs text-slate-500">Last updated: March 2026</p>
            <p className="text-sm leading-7 text-slate-700">
              By accessing or using CalcuAudit, you agree to use the platform solely for lawful financial analysis,
              accounting research, and audit working-paper preparation. CalcuAudit is provided as an analytical software
              aid on an &ldquo;as-is&rdquo; basis. You remain solely responsible for verifying all source inputs,
              accounting policy elections, covenant definitions in executed legal agreements, tax deductibility rules,
              and final audit conclusions.
            </p>
            <p className="text-sm leading-7 text-slate-700">
              You may not attempt to reverse-engineer server infrastructure, scrape or overload API endpoints, or upload
              malicious payloads. All software code, guides, and visual designs remain the intellectual property of
              CalcuAudit; you retain 100% ownership of all financial data and reports you generate.
            </p>
          </div>
        )}

        {page === 'cookie-policy' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2 text-emerald-700">
              <Cookie className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-wider">Cookie Policy</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900">Cookie &amp; Local Storage Policy</h1>
            <p className="text-sm leading-7 text-slate-700">
              CalcuAudit uses browser <code>localStorage</code> and essential cookies strictly to remember your consent
              preferences (<code>calcuaudit_consent_v2</code>), active currency/framework settings, and optional session
              authentication. Optional analytics cookies (<code>analytics_storage</code>) and Google AdSense cookies (
              <code>ad_storage</code>, <code>ad_user_data</code>, <code>ad_personalization</code>) are strictly gated
              behind your consent selection in compliance with Google Consent Mode v2 and EU/UK ePrivacy rules.
            </p>
          </div>
        )}

        {page === 'disclaimer' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-wider">Professional &amp; Audit Disclaimer</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900">Professional &amp; Statutory Audit Disclaimer</h1>
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm font-semibold text-amber-950">
              {STANDING_ANALYTICAL_DISCLAIMER}
            </div>
            <p className="text-sm leading-7 text-slate-700">
              CalcuAudit is a deterministic financial intelligence and audit working-paper software tool. It is NOT a
              licensed public accounting firm, statutory auditor, law firm, or registered investment advisor. Indicative
              audit opinion outputs (Unmodified, Qualified, or Adverse) and going-concern flags (ISA 570 / ASC 205-40)
              are analytical aids only and ALWAYS require independent verification and engagement partner judgment by a
              qualified licensed professional before issuing any statutory report or making financial decisions.
            </p>
          </div>
        )}
      </article>
    </div>
  );
};
