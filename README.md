# CalcuAudit — Financial Intelligence. Professional Audit. Clear Decisions.

CalcuAudit is a global financial intelligence, decimal-safe calculator suite, and ISA/IFRS professional audit platform engineered with React 19, TypeScript, Tailwind CSS v4, Express, Firebase Authentication & Firestore, Gemini AI (`gemini-4-hydrogen`), and Cloudflare Workers + D1 + R2 deployment artifacts.

## Core Capabilities

- **24 Decimal-Safe Financial Calculators (`src/engines/calculators.ts`)**: Powered by `decimal.js` with strict input validation, step-by-step formulas, schedules/charts, FAQs, Save, Copy, and PDF/Excel/CSV/JSON exports.
- **Global ISO 4217 Currency Engine (`src/engines/currency.ts`)**: 35+ currencies with live European Central Bank reference rates via `/api/currency/rates`. Never silently converts balances on display currency change and never assumes a 1:1 fallback when live FX feeds are unreachable.
- **Financial Intelligence Workspace (`src/engines/financialAnalysis.ts`)**: 13 standardized liquidity, profitability, efficiency, and leverage ratios, deterministic threshold-based problem detection with 10-point management action plans, and interactive Baseline vs. Scenario modelling.
- **Professional Audit Suite (`src/engines/audit.ts`)**: Clients & engagements, ISA 320 materiality, Trial Balance validation (never auto-balances), IAS 1 Financial Statement compilation, ISA 240 journal entry anomaly testing, ISA 520 analytical review, ISA 530 reproducible seeded sampling (Random, Systematic, MUS), Bank Reconciliation (never auto-verifies uncertain matches), IFRS 9 Receivables ECL, Payables duplicate & cut-off testing, IAS 2 Inventory NRV & negative stock checks, IAS 16 Fixed Asset depreciation recalculation, Working Papers (Preparer ≠ Reviewer segregation), Findings & Adjustments, and Server-Enforced Completion Gate (`POST /api/audit/verify-completion`).
- **Document Intelligence Centre (`src/views/DocumentIntelligenceView.tsx`)**: Deterministic spreadsheet (`.xlsx`/`.xls`) and text/CSV extraction plus optional server-side Gemini Multimodal OCR for PDFs/images, with sheet/page/cell provenance and mandatory human auditor validation.
- **Unified Reporting & Export Engine (`src/views/ReportsView.tsx`, `src/engines/exportEngine.ts`)**: 22 live report templates with real PDF (`jspdf` + `jspdf-autotable`), multi-sheet Excel (`xlsx`), CSV, JSON, Print, Copy, and Save.
- **CalcuAudit Intelligence (`POST /api/ai/assist`)**: Server-side Gemini integration with strict audit safeguards and prominent `AI-Assisted · Requires Human Verification` labeling.
- **Google-Only Authentication & Hardened Firestore Rules**: Firebase Auth (Google Sign-In exclusively) with strict multi-tenant ownership isolation (`firestore.rules`).

## Commands

```bash
npm install          # Install dependencies
npm run dev          # Run Express + Vite dev server on port 3000
npm test             # Run deterministic unit tests (calculators + audit engines)
npm run build        # Build production Vite bundle into dist/
npm run cf:deploy    # Build frontend & deploy Cloudflare Worker via Wrangler
```

## Documentation

See `/docs/CALCUAUDIT_ARCHITECTURE_AND_DEPLOYMENT.md` for architecture, database schema, security controls, Cloudflare Workers + D1 + R2 deployment instructions, and the honest release readiness checklist.
