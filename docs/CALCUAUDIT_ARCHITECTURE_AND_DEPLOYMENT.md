# CalcuAudit — Architecture, Security, Cloudflare Deployment & Release Report

## 1. Platform Architecture

CalcuAudit runs a unified TypeScript architecture shared across the AI Studio runtime (Express + Vite + Firebase Auth/Firestore) and the Cloudflare Edge production target (Cloudflare Workers + D1 SQL + R2 Private Evidence Vault):

- **Deterministic Calculation & Audit Core (`/src/engines/`)**: Pure TypeScript modules (`currency.ts`, `calculators.ts`, `financialAnalysis.ts`, `audit.ts`, `exportEngine.ts`) zero-coupled to DOM/UI so the exact same math runs in browser previews, Node/Express endpoints, Cloudflare Workers, and `node:test` suites.
- **Server-Side API Layer (`/server.ts` and `/worker/index.ts`)**:
  - `GET /api/health` — Live integration verification.
  - `GET /api/currency/rates?base=USD` — Live ECB/Frankfurter reference FX with 15-minute cache and honest HTTP 503 unavailability handling.
  - `POST /api/ai/assist` — Server-side `@google/genai` (`gemini-4-hydrogen`) with strict non-hallucination and audit-governance system instructions.
  - `POST /api/audit/verify-completion` — Server-enforced ISA 220 completion gate verifying Trial Balance equilibrium, ISA 320 materiality documentation, independent working paper review (`preparerUid != reviewerUid`), and High-risk finding resolution.
  - `POST /api/documents/extract` — Deterministic text/CSV parser + optional Gemini Multimodal OCR for binary PDFs/images.
  - `POST /api/keys/generate` — Cryptographically random `ca_live_*` key generation returning plaintext once and SHA-256 hash for storage.
  - `GET /robots.txt` & `GET /sitemap.xml` — Dynamic SEO crawl directives for all 24 calculator slugs.

## 2. Database Schemas

1. **Firebase Firestore (`/firebase-blueprint.json` + `/firestore.rules`)**:
   - `/users/{userId}` — Private profile isolated to owner (`planTier` immutable by client).
   - `/savedCalculations/{calcId}` — Saved calculator history.
   - `/savedReports/{reportId}` — Archived unified reports.
   - `/auditEngagements/{engagementId}` — Audit engagements with terminal `'Completed'` lock.
   - `/auditEvents/{eventId}` — Append-only immutable audit log.
2. **Cloudflare D1 Relational Schema (`/migrations/0001_initial_schema.sql`)**:
   - 27 normalized SQL tables covering organizations, memberships, clients, engagements, materiality, trial balances, GL entries, journals, bank reconciliations, AR/AP/Inventory/Fixed Assets, working papers, review notes, findings, documents, extracted values, reports, API keys, and audit logs.

## 3. Cloudflare Deployment Guide (Step-by-Step)

1. Install and authenticate Wrangler CLI:
   ```bash
   npm install -g wrangler
   wrangler login
   ```
2. Provision D1 Database and R2 Private Evidence Bucket:
   ```bash
   wrangler d1 create calcuaudit-db
   wrangler r2 bucket create calcuaudit-evidence-vault
   ```
3. Paste the returned `database_id` into `/wrangler.toml`.
4. Apply the initial relational migration:
   ```bash
   wrangler d1 migrations apply calcuaudit-db --remote
   ```
5. Configure server secrets securely (never commit to git):
   ```bash
   wrangler secret put GEMINI_API_KEY
   wrangler secret put FIREBASE_PROJECT_ID
   ```
6. Build and deploy:
   ```bash
   npm run cf:deploy
   ```

## 4. Honest Release Readiness Report

### Implemented & Verified
- All 24 decimal-safe financial calculators with unit tests (`src/engines/calculators.test.ts`).
- ISO 4217 currency engine (35+ currencies) with live ECB feed and zero silent 1:1 fallback.
- Financial Intelligence Workspace (13 ratios, threshold problem detector, 10-point action plans, interactive scenario modeller).
- Full Professional Audit Suite (Modules A–O) with unit tests (`src/engines/audit.test.ts`) and server-side completion gate.
- Document Intelligence Centre (real XLSX/CSV/TXT parsing + optional Gemini OCR + side-by-side auditor validation).
- Unified 22-template Report Engine with real PDF, multi-sheet Excel, CSV, JSON, Print, and Copy.
- Google Sign-In via Firebase Authentication + ESLint-validated, deployed Firestore Security Rules.
- Cloudflare Workers + D1 + R2 deployment configuration and SQL migrations.

### Requires External Credentials / Manual Configuration Before Production Launch
- **Cloudflare Production Deployment**: Requires your Cloudflare account credentials and `database_id` in `wrangler.toml` via `wrangler login` & `wrangler deploy`.
- **Gemini AI & PDF/Image OCR**: Requires `GEMINI_API_KEY` set in AI Studio Secrets or Cloudflare Worker Secrets (`wrangler secret put GEMINI_API_KEY`).
- **Live Subscription Billing**: Merchant payment provider (e.g., Stripe) credentials (`PAYMENT_PROVIDER_SECRET`) are not connected; entitlement architecture is in place without charging users.
- **Custom Domain & OAuth Authorized Domains**: Add your production Cloudflare domain to Firebase Console → Authentication → Settings → Authorized domains before going live.
