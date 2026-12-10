// ============================================================================
// CALCUAUDIT — 9 AUTHORITATIVE TECHNICAL ACCOUNTING & AUDIT GUIDES
// Original, practitioner-grade long-form content (~1,000+ words per guide)
// with worked examples across diverse synthetic entities (EUR, GBP, USD),
// exact formulas, standard citations, keyword plans, and structured FAQs
// for FAQPage JSON-LD & Google AdSense E-E-A-T compliance.
// ============================================================================

export interface GuideSection {
  heading: string;
  paragraphs: string[];
  formula?: string;
  bulletPoints?: string[];
  workedExample?: {
    title: string;
    rows: { label: string; value: string }[];
    takeaway: string;
  };
}

export interface SeoGuideArticle {
  slug: string;
  title: string; // Display H1
  metaTitle: string; // <= 60 chars
  metaDescription: string; // <= 155 chars
  category: string;
  standardsCited: string[];
  readingMinutes: number;
  updatedDate: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  searchIntent: 'Informational / Practitioner' | 'Transactional / Tool' | 'Commercial Investigation';
  ctaRoute: 'audit' | 'analysis' | 'calculators';
  ctaLabel: string;
  isLiveSampleReport?: boolean;
  summary: string;
  sections: GuideSection[];
  faqs: { question: string; answer: string }[];
}

export const SEO_GUIDES: SeoGuideArticle[] = [
  {
    slug: 'isa-320-materiality-calculator-guide',
    title: 'ISA 320 Materiality Calculator Guide: Overall, Performance & Clearly Trivial Thresholds',
    metaTitle: 'ISA 320 Materiality Calculator Guide | CalcuAudit',
    metaDescription: 'Calculate Overall Materiality, Performance Materiality, and Clearly Trivial thresholds under ISA 320, AU-C 320, and PCAOB AS 2105 with worked examples.',
    category: 'Audit Planning & Risk',
    standardsCited: ['ISA 320', 'ISA 450', 'AU-C 320', 'PCAOB AS 2105', 'ISA (UK) 320'],
    readingMinutes: 8,
    updatedDate: '2026-04-01',
    primaryKeyword: 'ISA 320 materiality calculator',
    secondaryKeywords: ['audit materiality benchmarks', 'performance materiality percentage', 'clearly trivial threshold ISA 450', 'revisit materiality adjusted PBT'],
    searchIntent: 'Transactional / Tool',
    ctaRoute: 'audit',
    ctaLabel: 'Open ISA 320 Materiality Engine',
    summary: 'Master benchmark selection, loss-making fallback switches, performance materiality haircuts, clearly trivial thresholds, and mid-audit materiality revisions when audit adjustments materially reduce Profit Before Tax.',
    sections: [
      {
        heading: '1. Why Audit Materiality Drives Every Substantive Procedure',
        paragraphs: [
          'Under ISA 320 (Materiality in Planning and Performing an Audit), AU-C 320, and PCAOB AS 2105, materiality is not an arbitrary mathematical formula—it is the quantitative and qualitative threshold above which misstatements, individually or in the aggregate, could reasonably be expected to influence the economic decisions of primary users of the financial statements. Every downstream audit decision—sample sizes for trade receivables confirmations, cut-off testing windows, tolerable misstatement on inventory counts, and whether unadjusted differences trigger a Qualified or Adverse opinion under ISA 705—flows directly from the materiality calculation established at planning and reassessed at completion.',
          'A frequent defect in static spreadsheet templates is treating materiality as a one-time planning figure calculated from draft client balances and never revisited. When substantive testing uncovers revenue cut-off reversals, unrecorded supplier invoices, expected credit loss shortfalls, or improperly capitalized repairs, Profit Before Tax (PBT) from continuing operations can shrink sharply—or flip into a loss. ISA 320.12 explicitly requires the engagement team to revise materiality whenever information comes to light during the audit that would have caused the auditor to determine a different amount initially.'
        ],
        bulletPoints: [
          'Overall Materiality (OM): The top-level threshold applied to the financial statements as a whole.',
          'Performance Materiality (PM): Set below Overall Materiality (typically 50%–75% of OM) to reduce to an appropriately low level the probability that the aggregate of uncorrected and undetected misstatements exceeds OM.',
          'Clearly Trivial Threshold (CTT / SAD Nominal): Typically 3%–5% of OM under ISA 450.A2. Items below CTT do not need to be accumulated on the Summary of Unadjusted Differences (SUD).',
          'Specific Materiality (ISA 320.10): Lower thresholds for sensitive balances such as debt covenant headroom, executive remuneration, or related-party disclosures.'
        ]
      },
      {
        heading: '2. Selecting Benchmarks & Automatic Fallbacks When PBT <= 0',
        paragraphs: [
          'Selecting an appropriate benchmark depends on the entity’s ownership structure, financing covenants, lifecycle stage, and earnings stability. For established, profit-oriented commercial enterprises—such as precision manufacturers, distributors, and mature software companies—Profit Before Tax (PBT) from continuing operations is the primary benchmark, typically calibrated at 5% of PBT (acceptable range 3%–10% depending on public interest entity status and covenant sensitivity).',
          'However, when an entity reports a pre-tax loss, near break-even earnings, or volatile margins—such as an early-stage SaaS company or a cyclical manufacturer—5% of PBT produces a negative or nonsensical threshold. Auditors must switch automatically to a positive, stable benchmark: Total Revenue (0.5%–1.0%), Gross Profit (1.0%–2.0%), Total Assets (0.5%–2.0% for asset-heavy real estate or infrastructure), Total Equity (1.0%–3.0%), or Total Expenses (0.5%–2.0% for non-profit entities). Every benchmark switch must be documented with its rationale and primary user focus.'
        ],
        formula: 'Overall Materiality (OM) = Benchmark × Benchmark % | Performance Materiality (PM) = OM × (50% to 75%) | Clearly Trivial (CTT) = OM × (3% to 5%)'
      },
      {
        heading: '3. Worked Example: Planning vs. Adjusted PBT Materiality Revisit',
        paragraphs: [
          'Consider a synthetic European industrial manufacturer—Kestrel Precision Manufacturing GmbH (EUR)—reporting Draft Profit Before Tax of €2,400,000 before audit adjustments. Using standard calibration for a private borrower with senior bank facilities (5.0% of Draft PBT for Overall Materiality, 70% of OM for Performance Materiality, and 5% of OM for Clearly Trivial), planning materiality yields an OM of €120,000, PM of €84,000, and CTT of €6,000.',
          'During substantive fieldwork, the client records two audit adjustments (a €280,000 revenue cut-off reversal and €180,000 of expensed routine machine maintenance), lowering Post-Booked PBT to €1,940,000. Three additional unbooked findings (an IFRS 9 credit loss shortfall of €165,000, an IAS 2 inventory NRV write-down of €95,000, and unrecorded energy invoices of €80,000) total €340,000 of quantitative SUD—2.83x planning OM. On a Fully Adjusted Pro-Forma basis, PBT falls 33.3% from €2,400,000 to €1,600,000. Recomputing revised materiality at 5.0% of adjusted PBT lowers OM to €80,000 (PM €56,000, CTT €4,000), raising the unbooked SUD multiple to 4.25x revised OM and prompting immediate ISA 320.12 partner reassessment.'
        ],
        workedExample: {
          title: 'Worked ISA 320 Calibration — Kestrel Precision Manufacturing GmbH (EUR)',
          rows: [
            { label: 'Draft Profit Before Tax (Planning Benchmark)', value: '€2,400,000.00' },
            { label: 'Planning Overall Materiality (5.0% of Draft PBT)', value: '€120,000.00' },
            { label: 'Planning Performance Materiality (70.0% of OM)', value: '€84,000.00' },
            { label: 'Clearly Trivial Threshold (5.0% of OM)', value: '€6,000.00' },
            { label: 'Fully Adjusted Pro-Forma PBT (After All AJEs)', value: '€1,600,000.00' },
            { label: 'Revised OM under ISA 320.12 (5.0% of Adjusted PBT)', value: '€80,000.00 (-33.3%)' }
          ],
          takeaway: 'Always verify whether downward earnings adjustments trigger ISA 320.12 materiality revision and whether loss-making entities require an immediate switch to Revenue or Total Assets.'
        }
      },
      {
        heading: '4. Common Audit Inspection Findings on Materiality',
        paragraphs: [
          'Global audit regulators (PCAOB, FRC AQR, ASIC, CPAB) repeatedly highlight three deficiencies in materiality working papers: (1) defaulting Performance Materiality to 75% despite prior-period adjustments or control weaknesses (where 50%–65% is warranted), (2) omitting Specific Materiality for covenant-sensitive balances such as Unrestricted Cash when headroom is tight, and (3) failing to revisit materiality under ISA 320.12 when actual adjusted earnings fall materially below planning expectations. CalcuAudit computes materiality deterministically in Decimal.js, triggers an automatic benchmark fallback whenever PBT <= 0, and surfaces an explicit ISA 320.12 revisit prompt whenever adjusted PBT drops materially.'
        ]
      }
    ],
    faqs: [
      {
        question: 'What percentage of Profit Before Tax is standard for ISA 320 Overall Materiality?',
        answer: 'For stable, profit-oriented entities, 5% of Profit Before Tax from continuing operations is standard practice (typically ranging from 3% for listed/PIE entities up to 10% for closely held private companies without external debt covenants).'
      },
      {
        question: 'What benchmark should an auditor use when a company has a pre-tax loss (PBT <= 0)?',
        answer: 'When PBT is zero or negative, PBT is unusable as a benchmark. Auditors switch to a stable positive base such as 0.5%–1.0% of Total Revenue, 0.5%–2.0% of Total Assets, or 0.5%–2.0% of Total Expenses for cost-center/non-profit entities.'
      },
      {
        question: 'Are classification misstatements exempt from materiality evaluation?',
        answer: 'No. Under ISA 450.11, classification misstatements (such as presenting restricted escrow funds inside unrestricted current cash) must be evaluated both qualitatively and quantitatively—especially when they affect debt covenants or liquidity ratios.'
      }
    ]
  },
  {
    slug: 'ias-1-74-covenant-breach-debt-classification',
    title: 'IAS 1.74 Covenant Breach & Debt Classification: Reporting-Date Waivers vs. Post-Period Waivers',
    metaTitle: 'IAS 1.74 Covenant Breach & Debt Classification | CalcuAudit',
    metaDescription: 'Learn IAS 1.69–76, ASC 470-10-45, and FRS 102 rules for loan covenant breaches, reporting-date vs post-period waivers, and per-basis debt reclassification.',
    category: 'Debt Covenants & Presentation',
    standardsCited: ['IAS 1.69–76', 'IAS 1.74', 'IAS 1.75', 'IAS 1.76', 'ASC 470-10-45', 'FRS 102 §4.7'],
    readingMinutes: 9,
    updatedDate: '2026-04-01',
    primaryKeyword: 'IAS 1.74 covenant breach debt reclassification',
    secondaryKeywords: ['waiver after reporting date IAS 1.76', 'IAS 1.75 12 month grace period', 'ASC 470-10-45 vs IAS 1.74', 'loan covenant current liability'],
    searchIntent: 'Informational / Practitioner',
    ctaRoute: 'audit',
    ctaLabel: 'Run Per-Basis Covenant & IAS 1.74 Test',
    summary: 'Understand why a reporting-date covenant breach reclassifies the linked long-term loan to Current Liabilities under IAS 1.74, why post-period waivers do NOT cure IFRS balance sheet classification, and how US GAAP differs.',
    sections: [
      {
        heading: '1. The Core Principle of IAS 1.74 (and the 2024 Amendments to IAS 1)',
        paragraphs: [
          'Under IAS 1.69(d) and IAS 1.74, an entity classifies a liability as non-current ONLY if, at the end of the reporting period, it has the right to defer settlement of the liability for at least twelve months after the reporting period. When an entity breaches a covenant of a long-term loan arrangement on or before the reporting date—with the effect that the liability becomes payable on demand—the entity MUST classify the linked loan facility as a Current Liability at the reporting date, even if the lender agrees after the reporting period and before authorization of the financial statements not to demand immediate payment.',
          'The logic of IAS 1.74 is strict and bright-line: at 11:59 PM on the reporting date, the borrower did not possess an unconditional right to defer settlement for at least 12 months. Subsequent events—even an unconditional written waiver signed by the bank two weeks later—do not retroactively rewrite legal rights that existed on the balance sheet date. Instead, a waiver obtained after the reporting date is a non-adjusting event under IAS 10 and IAS 1.76, requiring transparent footnote disclosure and informing the ISA 570 going-concern assessment while leaving the debt inside Current Liabilities.'
        ],
        bulletPoints: [
          'Waiver obtained ON OR BEFORE reporting date with >= 12 months grace period (IAS 1.75): Loan remains Non-Current.',
          'Waiver obtained ON OR BEFORE reporting date with < 12 months grace period: Loan MUST be reclassified to Current Liabilities.',
          'Waiver obtained AFTER reporting date (IAS 1.76): Under IFRS and UK FRS 102, loan MUST remain Current; disclose post-period waiver separately and evaluate ISA 570 going concern.',
          'Future covenants tested ONLY after the reporting date (2024 IAS 1.72B amendment): Do not affect reporting-date classification, though IAS 1.76ZA requires disclosure of covenant terms and compliance risk.'
        ]
      },
      {
        heading: '2. Critical Difference Between IFRS (IAS 1.74) and US GAAP (ASC 470-10-45)',
        paragraphs: [
          'Cross-border preparers and auditors frequently confuse IFRS with US GAAP on post-period waivers. Under US GAAP (ASC 470-10-45-11), a debt obligation that is callable due to a covenant violation at the balance sheet date CAN remain classified as non-current if the lender formally waives the right to demand repayment for more than one year from the balance sheet date BEFORE the financial statements are issued (or available to be issued), provided it is not probable that the borrower will fail future periodic covenants within that 12-month window.',
          'Under IFRS (IAS 1.74–76) and UK GAAP (FRS 102 §4.7), no such post-period cure exists. This divergence is one of the highest-impact GAAP-to-IFRS differences for leveraged companies: a single $4,800,000 senior credit facility can swing Current Ratio from 1.95x down to 0.94x and turn positive working capital into a working capital deficit purely because the waiver letter was executed on January 14 instead of December 31.'
        ],
        formula: 'IFRS Non-Current Eligibility = (No Reporting-Date Breach) OR (Written Waiver Executed <= Reporting Date AND Grace Period >= 12 Months)'
      },
      {
        heading: '3. Why Covenant Testing MUST Run Independently Inside Each Reporting Basis',
        paragraphs: [
          'A subtle yet destructive analytical error in rigid audit templates is evaluating a covenant breach once on the Fully Adjusted ledger and then blindly injecting the IAS 1.74 debt reclassification into Draft or Post-Booked columns that actually passed the covenant. Suppose a synthetic maritime operator—Meridian Freight & Ports Corp. (USD)—has a $1,800,000 Minimum Unrestricted Cash covenant attached to its $4,800,000 Senior Facility. On the Client Draft basis, unrestricted cash is $2,350,000 (PASS). After booking a $250,000 cash cut-off reversal (Post-Booked basis), cash stands at $2,100,000 (still PASS). Only when an unbooked $420,000 restricted port-bond reclassification is applied on the Fully Adjusted Pro-Forma basis does unrestricted cash drop to $1,680,000—breaching the $1,800,000 floor by $120,000.',
          'Because Client Draft ($2.35M) and Post-Booked ($2.10M) both satisfy the cash covenant, neither column may show IAS 1.74 reclassification. Only the Fully Adjusted Pro-Forma and Audit-Risk Pro-Forma bases breach the floor and reclassify the specific linked $4,800,000 Senior Facility to Current Liabilities—while also flagging a cross-default check if additional loan facilities exist on the balance sheet.'
        ],
        workedExample: {
          title: 'Per-Basis Covenant Cascade — Meridian Freight & Ports Corp. (Min Cash >= $1,800,000)',
          rows: [
            { label: '(A) Client Draft Unrestricted Cash', value: '$2,350,000 -> PASS (Facility stays Non-Current)' },
            { label: '(B) Post-Booked Unrestricted Cash (after -$250K cut-off)', value: '$2,100,000 -> PASS (Facility stays Non-Current)' },
            { label: '(C) Fully Adjusted Pro-Forma Cash (after -$420K reclass)', value: '$1,680,000 -> BREACH (IAS 1.74 Reclass $4,800,000)' },
            { label: 'Cross-Default Review Note', value: 'Check secondary equipment leases & revolving lines for cross-default triggers' }
          ],
          takeaway: 'Evaluate every user-defined covenant independently inside each reporting basis and reclassify ONLY the specific loan facility linked to the breached covenant (plus any verified cross-default facilities).'
        }
      },
      {
        heading: '4. Audit Evidence Required Before Finalizing Debt Classification',
        paragraphs: [
          'Before finalizing debt classification, auditors must inspect the executed credit agreement—not management summaries—to confirm the exact contractual definition of Unrestricted Cash, EBIT/EBITDA, Net Debt, covenant testing dates, cross-default clauses across all facilities, and exact execution timestamps on any lender waiver letter. Where an entity has zero debt covenants, audit software must honestly display "No covenants entered" rather than inventing synthetic thresholds.'
        ]
      }
    ],
    faqs: [
      {
        question: 'Does a bank waiver signed in January remove IAS 1.74 current classification at December 31?',
        answer: 'No under IFRS (IAS 1.74–76) and UK FRS 102. A waiver signed after December 31 is a non-adjusting post-period event disclosed under IAS 1.76; the loan remains Current at December 31. Under US GAAP (ASC 470-10-45), a pre-issuance waiver covering >=12 months may preserve non-current classification.'
      },
      {
        question: 'Should ordinary accounts payable be deducted when testing a minimum unrestricted cash covenant?',
        answer: 'No, unless the signed loan agreement explicitly defines cash as net of specific contractual cash claims. Deducting ordinary trade payables without contractual basis invents false covenant breaches.'
      },
      {
        question: 'Does IAS 7.48 govern reclassifying restricted cash out of Current Assets?',
        answer: 'No. IAS 1.66 and IAS 1.69 govern current vs. non-current balance sheet classification of restricted cash. IAS 7.48 governs footnote disclosure of cash balances not available for use.'
      }
    ]
  },
  {
    slug: 'ifrs-9-expected-credit-loss-calculator-guide',
    title: 'IFRS 9 Expected Credit Loss (ECL) & ASC 326 CECL Calculator Guide: Provision Matrix on Adjusted Receivables',
    metaTitle: 'IFRS 9 ECL & ASC 326 CECL Calculator Guide | CalcuAudit',
    metaDescription: 'Build an IFRS 9 simplified provision matrix and ASC 326 CECL allowance on adjusted gross trade receivables after revenue and cash cutoff adjustments.',
    category: 'Receivables & Credit Loss',
    standardsCited: ['IFRS 9.5.5.15', 'ASC 326 (CECL)', 'FRS 102 §11.21', 'ISA 540'],
    readingMinutes: 8,
    updatedDate: '2026-04-01',
    primaryKeyword: 'IFRS 9 expected credit loss calculator',
    secondaryKeywords: ['provision matrix trade receivables', 'ASC 326 CECL aging schedule', 'adjusted gross receivables ECL base', 'allowance for credit losses shortfall'],
    searchIntent: 'Transactional / Tool',
    ctaRoute: 'audit',
    ctaLabel: 'Open IFRS 9 / CECL Provision Matrix',
    summary: 'Learn how to reconcile your trade receivables aging schedule to adjusted gross GL balances after revenue and cash cut-off AJEs, calibrate forward-looking loss rates, and quantify the exact ECL shortfall.',
    sections: [
      {
        heading: '1. The Sequencing Trap: Why You Must Adjust Gross Receivables BEFORE Running ECL',
        paragraphs: [
          'Under IFRS 9.5.5.15 (simplified approach for trade receivables without a significant financing component) and US GAAP ASC 326 (CECL), entities measure a loss allowance equal to lifetime Expected Credit Losses across their trade receivables portfolio. Yet one of the most frequent sequencing bugs in both manual spreadsheets and rigid audit tools is applying the provision matrix to the UNADJUSTED Draft trade receivables balance.',
          'Consider a synthetic medical device distributor—Continental MedDevices B.V. (EUR)—during year-end fieldwork: first, revenue cut-off testing reverses €210,000 of January shipments prematurely invoiced in December (Cr Trade Receivables €210,000). Next, cash cut-off testing uncovers €260,000 of January customer receipts backdated into December cash (Dr Trade Receivables €260,000). Together, those two adjustments shift Gross Trade Receivables from €4,100,000 to €4,150,000. Running the ECL matrix on the unadjusted €4,100,000 balance—or worse, on net receivables after subtracting the old allowance—produces an invalid allowance and breaks tie-out to the adjusted general ledger.'
        ],
        formula: 'Adjusted Gross AR = Draft Gross AR + Cutoff & Cash Reversal AJEs | Required ECL = Σ (Bucket Gross AR × Forward-Looking Loss Rate %) | ECL Shortfall = Required ECL - Booked Allowance'
      },
      {
        heading: '2. Constructing an Audit-Defensible Provision Matrix',
        paragraphs: [
          'An audit-ready IFRS 9 / CECL provision matrix starts with historical credit loss rates observed over a rolling 24-to-36-month migration window (tracking how invoices roll from Current through 31–60, 61–90, and >90 days past due into eventual write-off). Under IFRS 9.5.5.17 and ASC 326-20-30-8, historical loss rates cannot be applied mechanically; they must be calibrated for reasonable and supportable forward-looking macroeconomic conditions (sector default rates, interest-rate stress on hospital or retail buyers, and known insolvencies).',
          'Individually credit-impaired debtors (such as a customer entering insolvency administration) must be segregated from collective aging buckets and measured at their specific probability-weighted recovery value so they do not distort collective loss percentages.'
        ],
        workedExample: {
          title: 'Worked IFRS 9 Provision Matrix — Continental MedDevices B.V. (Adjusted Gross AR €4,150,000)',
          rows: [
            { label: 'Current (0–30 days): €2,700,000 × 0.8%', value: '€21,600.00' },
            { label: '31–60 days past due: €780,000 × 3.5%', value: '€27,300.00' },
            { label: '61–90 days past due: €410,000 × 12.0%', value: '€49,200.00' },
            { label: 'Over 90 days past due: €260,000 × 45.0%', value: '€117,000.00' },
            { label: 'Total Required Lifetime ECL (Adjusted Base €4,150,000)', value: '€215,100.00' },
            { label: 'Less: Booked Credit Loss Allowance', value: '(€65,100.00)' },
            { label: 'Proposed ECL Shortfall Adjustment (Dr Bad Debt Exp / Cr Allowance)', value: '€150,000.00' }
          ],
          takeaway: 'After posting the €150,000 ECL adjustment, Net Trade Receivables reconcile cleanly to €4,150,000 - €215,100 = €3,934,900.'
        }
      },
      {
        heading: '3. Tax Deductibility & Deferred Tax Review on ECL Adjustments (IAS 12 / ASC 740)',
        paragraphs: [
          'When an auditor proposes an additional collective ECL provision, pre-tax profit declines dollar-for-dollar. However, in many tax jurisdictions, general or collective expected credit loss allowances are NOT immediately deductible for corporate income tax until specific debts become legally uncollectible. Instead, the adjustment creates a deductible temporary difference giving rise to a Deferred Tax Asset under IAS 12 or ASC 740—subject to probable taxable profit recoverability testing. CalcuAudit therefore displays adjusted Net Profit both pre-tax-effect and tax-effected alongside an explicit deferred-tax review flag.'
        ]
      }
    ],
    faqs: [
      {
        question: 'Should IFRS 9 ECL be calculated on gross or net trade receivables?',
        answer: 'Always on adjusted GROSS trade receivables (after posting revenue cut-off and cash window-dressing adjustments), never on net receivables after deducting the existing allowance.'
      },
      {
        question: 'What happens if the AR aging report total does not match the adjusted general ledger?',
        answer: 'The sub-ledger-to-GL reconciliation variance must be investigated and resolved before finalizing ECL. CalcuAudit automatically compares the aging schedule total against adjusted gross trade receivables and alerts the reviewer.'
      }
    ]
  },
  {
    slug: 'audit-adjusting-entries-aje-sud-isa-450',
    title: 'Audit Adjusting Entries (AJE) & Summary of Unadjusted Differences (SUD) Under ISA 450 & ISA 705',
    metaTitle: 'Audit Adjusting Entries (AJE) & SUD Guide (ISA 450) | CalcuAudit',
    metaDescription: 'Separate Client Draft, Post-Booked, Pro-Forma, and Audit-Risk bases, build balanced multi-line AJEs, and evaluate SUD pervasiveness under ISA 450 & ISA 705.',
    category: 'Audit Completion & Opinions',
    standardsCited: ['ISA 450', 'ISA 705', 'AU-C 450', 'PCAOB AS 2810', 'AU-C 705', 'ISA (UK) 705'],
    readingMinutes: 9,
    updatedDate: '2026-04-01',
    primaryKeyword: 'summary of unadjusted differences ISA 450',
    secondaryKeywords: ['audit adjusting journal entries AJE', 'ISA 705 qualified vs adverse opinion', 'pro forma vs post booked financial statements', 'classification misstatements SUD'],
    searchIntent: 'Informational / Practitioner',
    ctaRoute: 'audit',
    ctaLabel: 'Open AJE & SUD Remediation Studio',
    summary: 'Eliminate double-counting and unexplained balance sheet plugs by separating the four audit reporting bases, enforcing commutative multi-line AJEs, tracking quantitative vs. classification SUD separately, and applying objective ISA 705 criteria.',
    sections: [
      {
        heading: '1. The Four Mandatory Reporting Bases in Every Audit File',
        paragraphs: [
          'Confusion across financial health reports, fixed trial balances, and audit summaries almost always stems from mixing reporting bases. A rigorous audit architecture explicitly computes and labels four separate bases from one deterministic ledger engine: (A) Client Draft (raw unadjusted GL before any audit entries), (B) Post-Booked (the actual financial statements management intends to issue after posting client-accepted AJEs), (C) Fully Adjusted / Pro-Forma (a pro-forma view applying all booked and unbooked AJEs so remaining SUD is zero by construction), and (D) Audit-Risk View (Pro-Forma showing the Post-Booked ledger stressed by remaining unbooked SUD items).',
          'Equally vital: a Fixed Audit Package that applies all AJEs in pro-forma must NEVER print a bare line reading "Remaining unadjusted differences: 0" when management has not booked those entries in its live general ledger. Instead, the header must clearly separate: Applied in pro-forma: X of Y | Booked by client: A of Y | Remaining unbooked: B (amount).'
        ],
        bulletPoints: [
          'Basis (A) Client Draft: Unadjusted general ledger used to establish initial ISA 320 materiality.',
          'Basis (B) Post-Booked: Management’s updated ledger after recording client-accepted entries.',
          'Basis (C) Fully Adjusted (Pro-Forma): Hypothetical clean balance sheet and P&L if management posted every audit finding.',
          'Basis (D) Audit-Risk (Pro-Forma): Measures the quantitative and classification impact of unbooked SUD directly against the Post-Booked ledger.'
        ]
      },
      {
        heading: '2. Zero-Plug Double-Entry Integrity & Commutative Journal Application',
        paragraphs: [
          'In double-entry accounting, an asset write-down such as an IFRS 9 ECL shortfall (Dr Bad Debt Expense / Cr Allowance for ECL) or an IAS 2 inventory NRV write-down (Dr Cost of Sales / Cr Inventory) reduces Total Assets and reduces Profit/Equity by the exact same amount—it has ZERO impact on Total Liabilities or Current Liabilities. Only liability accruals such as unrecorded supplier invoices (Dr Expense Accounts / Cr Trade Payables) increase Current Liabilities.',
          'Furthermore, well-engineered audit software guarantees commutativity: applying Adjusting Entry X before Adjusting Entry Y must produce the exact same trial balance, income statement, balance sheet, and ratios as applying Y before X. CalcuAudit validates strict Debit = Credit balance on every multi-line AJE and enforces a Reconciliation Gate that blocks final PDF or Excel export if Assets != Liabilities + Equity or Current Liabilities > Total Liabilities.'
        ]
      },
      {
        heading: '3. Separating Quantitative P&L SUD from Classification Misstatements',
        paragraphs: [
          'Under ISA 450.A3, auditors must evaluate misstatements of presentation and disclosure (classification misstatements) alongside quantitative income-statement misstatements. For example, an unbooked €320,000 reclassification from unrestricted operating cash to Non-Current Restricted Cash has €0 impact on Profit Before Tax, yet it directly alters Working Capital, Current Ratio, Quick Ratio, and bank covenant compliance. Best practice is to present quantitative P&L SUD items and classification SUD items in separate schedules, showing totals both excluding and including classification misstatements.'
        ]
      },
      {
        heading: '4. Evaluating Qualified vs. Adverse Opinion Under ISA 705 (Without Hardcoding)',
        paragraphs: [
          'Under ISA 705.07–08, AU-C 705, and PCAOB AS 3105, an auditor expresses an Unmodified Opinion when uncorrected misstatements are below Overall Materiality, a Qualified Opinion when misstatements are material but NOT pervasive, and an Adverse Opinion when misstatements are both material AND pervasive (affecting a substantial proportion of the financial statements or fundamental to users’ understanding). Crucially, going-concern uncertainty—even when severe—is reported separately in a "Material Uncertainty Related to Going Concern" section under ISA 570 when adequately disclosed, rather than automatically forcing an Adverse Opinion. Every automated output must carry the label "Indicative opinion — subject to engagement partner judgment."'
        ]
      }
    ],
    faqs: [
      {
        question: 'Does a SUD multiple above Overall Materiality automatically require an Adverse Opinion?',
        answer: 'No. ISA 705 requires evaluating whether misstatements are pervasive across multiple financial statement lines, % of PBT, % of Total Assets, and primary user decisions—always subject to engagement partner judgment.'
      },
      {
        question: 'Why must multi-line AJEs preserve exact expense account splits?',
        answer: 'Posting unrecorded invoices across their exact underlying cost accounts (e.g., freight vs. warehouse utilities) preserves departmental gross margin analytics, fixed trial balance tie-out, and audit trail traceability.'
      }
    ]
  },
  {
    slug: 'financial-ratio-analysis-guide',
    title: 'Financial Ratio Analysis Guide: Current Ratio, Quick Ratio, DSO, DIO, DPO & Interest Coverage',
    metaTitle: 'Financial Ratio Analysis Guide (DSO, Current, IC) | CalcuAudit',
    metaDescription: 'Exact formulas for Current Ratio, Quick Ratio, DSO (Net vs Gross), DIO, DPO, Debt/Equity, and Interest Coverage using adjusted audit balances.',
    category: 'Financial Health & Liquidity',
    standardsCited: ['IAS 1', 'IFRS 7', 'IAS 7', 'ASC 210', 'FRS 102'],
    readingMinutes: 8,
    updatedDate: '2026-04-01',
    primaryKeyword: 'financial ratio analysis guide',
    secondaryKeywords: ['DSO net vs gross receivables formula', 'quick ratio excluding restricted cash', 'interest coverage EBIT formula', 'working capital ratio after debt reclassification'],
    searchIntent: 'Informational / Practitioner',
    ctaRoute: 'analysis',
    ctaLabel: 'Open Financial Health Engine',
    summary: 'Avoid stale balances, division-by-zero artifacts, and hidden denominator mismatches by calculating guarded liquidity, leverage, efficiency, and coverage ratios directly from your active adjusted ledger with transparent printed formulas.',
    sections: [
      {
        heading: '1. Why Ratios Computed on Unadjusted Balances Mislead Lenders and Boards',
        paragraphs: [
          'Financial ratios are only as reliable as the balances feeding their numerators and denominators. When analysts compute liquidity and efficiency ratios before adjusting for revenue cut-off reversals, ECL allowances, inventory write-downs, unrecorded payables, restricted cash exclusions, and IAS 1.74 debt reclassifications, the resulting dashboard creates an illusion of safety. Equally damaging is mixing bases—for example, taking adjusted Revenue from the Fully Adjusted P&L while leaving unadjusted Trade Receivables in the DSO numerator.',
          'Universal ratio engines must also handle real-world edge cases cleanly: service and SaaS companies with zero inventory (DIO = "n/m"), debt-free companies with zero interest expense (Interest Coverage = "n/m"), negative-equity restructurings (Debt/Equity = "n/m — negative equity"), and single-year uploads without opening balances (Operating Cash Flow = "Input required"). Never print Infinity, NaN, or fabricated zero-denominator figures.'
        ]
      },
      {
        heading: '2. Core Liquidity & Leverage Ratios (Exact Audit Definitions)',
        paragraphs: [
          'Liquidity ratios must exclude Non-Current Restricted Cash from Current Assets per IAS 1.66 / IAS 1.69, and must include reclassified Long-Term Debt inside Current Liabilities ONLY on reporting bases that breach a linked covenant without a framework-valid waiver.'
        ],
        bulletPoints: [
          'Working Capital = Current Assets - Current Liabilities.',
          'Current Ratio = Current Assets / Current Liabilities (displays "n/m" if Current Liabilities <= 0).',
          'Quick Ratio (Acid-Test) = (Unrestricted Cash + Net Trade Receivables) / Current Liabilities.',
          'Interest Coverage = EBIT / Gross Interest Expense, where EBIT = Operating Profit (or PBT + Finance Costs). Displays "n/m" when gross interest = 0.',
          'Debt / Equity = (Short-Term Debt + Long-Term Debt) / Total Equity (displays "n/m — negative equity" when Equity <= 0).',
          'Total Liabilities / Equity = Total Liabilities / Total Equity.'
        ]
      },
      {
        heading: '3. Configurable DSO, DIO & DPO: Net vs. Gross and Year-End vs. Average',
        paragraphs: [
          'Days Sales Outstanding (DSO), Days Inventory Outstanding (DIO), and Days Payables Outstanding (DPO) frequently differ by 3 to 10 days across analyst reports simply because one model uses Net Trade Receivables at period-end while another uses Gross Trade Receivables averaged with opening balances. Neither convention is universally wrong—what is wrong is hiding which convention was used.',
          'For example, at synthetic CloudPulse Analytics Inc. (USD) with Adjusted Revenue of $14,200,000, Gross Receivables of $2,480,000, and Allowance of $110,000 (Net AR $2,370,000), Year-End Net DSO equals ($2,370,000 ÷ $14,200,000) × 365 = 60.9 days, whereas Gross DSO equals 63.7 days. Because CloudPulse is a pure SaaS business with $0 inventory, DIO is cleanly reported as "n/m" rather than "0.0 days" or "NaN". For interim periods (such as 6-month H1 financials), the period days multiplier adjusts automatically (181–184 days instead of 365).'
        ],
        formula: 'DSO = (Period-End or Avg Net/Gross AR ÷ Revenue) × Period Days | DIO = (Inventory ÷ COGS) × Period Days | DPO = (Trade Payables ÷ COGS) × Period Days'
      },
      {
        heading: '4. Why Operating Cash Flow & Cash Conversion Must Never Be Fabricated',
        paragraphs: [
          'A critical red flag in generic financial dashboards is inventing an Operating Cash Flow figure when only a single-period closing Trial Balance was uploaded. Without prior-period opening working capital balances (opening AR, Inventory, and Trade Payables) or an uploaded Statement of Cash Flows, working capital deltas cannot be derived mathematically. Whenever prior-period balances or an explicit cash flow statement are absent, honest audit software displays "Input required" for Operating Cash Flow and Cash Conversion.'
        ]
      }
    ],
    faqs: [
      {
        question: 'Why does Quick Ratio exclude inventory and prepayments?',
        answer: 'Quick Ratio (Acid-Test) measures immediate near-cash coverage of short-term liabilities using only Unrestricted Cash and Net Trade Receivables, excluding slower-moving inventory, prepayments, and non-current restricted cash.'
      },
      {
        question: 'How should Interest Coverage be displayed for a debt-free company?',
        answer: 'When Gross Interest Expense is zero, Interest Coverage should display "n/m" (not meaningful — no debt service) rather than Infinity, NaN, or an arbitrary cap.'
      }
    ]
  },
  {
    slug: 'going-concern-assessment-isa-570',
    title: 'Going Concern Assessment Guide (ISA 570, ASC 205-40 & ISA UK 570): Liquidity Stress & Disclosures',
    metaTitle: 'Going Concern Assessment Guide (ISA 570) | CalcuAudit',
    metaDescription: 'Evaluate going concern triggers, 12-month liquidity stress, scenario covenant testing, and separate ISA 570 / ASC 205-40 audit report disclosures.',
    category: 'Going Concern & Stress Testing',
    standardsCited: ['ISA 570 (Revised)', 'IAS 1.25–26', 'ASC 205-40', 'PCAOB AS 2415', 'ISA (UK) 570'],
    readingMinutes: 8,
    updatedDate: '2026-04-01',
    primaryKeyword: 'going concern assessment ISA 570',
    secondaryKeywords: ['material uncertainty related to going concern', 'ISA 570 vs ISA 705 adverse opinion', 'covenant breach scenario stress testing', '12 month liquidity forecast audit'],
    searchIntent: 'Informational / Practitioner',
    ctaRoute: 'audit',
    ctaLabel: 'Open Going Concern & Scenario Stress Tool',
    summary: 'Learn how to distinguish ISA 570 going-concern reporting from ISA 705 opinion modifications, run covenant-aware Bear-case stress tests across ALL user covenants, and document management’s 12-month mitigation plans.',
    sections: [
      {
        heading: '1. Management’s Duty vs. the Auditor’s Responsibility',
        paragraphs: [
          'Under IAS 1.25–26 (and ASC 205-40 under US GAAP), management is responsible for assessing the entity’s ability to continue as a going concern for at least 12 months from the reporting date (under IFRS) or 12 months from the date the financial statements are issued or available to be issued (under US GAAP and ISA (UK) 570). The auditor’s responsibility under ISA 570 (Revised) is to obtain sufficient appropriate audit evidence regarding management’s use of the going-concern basis of accounting and to conclude whether a Material Uncertainty Related to Going Concern (MURGC) exists.',
          'Quantitative events that immediately require heightened ISA 570 procedures include negative working capital, a Current Ratio below 1.00x, unwaived loan covenant breaches triggering acceleration or IAS 1.74 current reclassification, recurring operating cash deficits, negative shareholders’ equity, substantial debt maturities falling due within 12 months without committed refinancing, or loss of a key customer or operating license.'
        ]
      },
      {
        heading: '2. Reporting Matrix: Separate ISA 570 Paragraph vs. Modified Opinion',
        paragraphs: [
          'One of the most persistent misconceptions in audit reporting is conflating a going-concern uncertainty with an Adverse Opinion. Under ISA 570.22, if management appropriately uses the going-concern basis and makes ADEQUATE disclosure of the material uncertainty in the notes, the auditor does NOT modify the opinion for going concern—instead, the auditor includes a separate section titled "Material Uncertainty Related to Going Concern" immediately after the Basis for Opinion section. Only if management refuses to make adequate disclosure does going concern itself trigger a Qualified or Adverse opinion under ISA 570.23.'
        ],
        bulletPoints: [
          'Going-concern basis appropriate + Material uncertainty adequately disclosed -> Separate ISA 570 MURGC section (does not itself force Adverse).',
          'Going-concern basis appropriate + Material uncertainty NOT disclosed -> Qualified or Adverse Opinion (ISA 570.23 / ISA 705).',
          'Going-concern basis INAPPROPRIATE (liquidation imminent) -> Adverse Opinion (ISA 570.21) unless prepared on a break-up basis.'
        ]
      },
      {
        heading: '3. Scenario Stress Testing Across Every Active Covenant',
        paragraphs: [
          'A robust ISA 570 review tests whether the entity can survive plausible downside shocks—modeled across Base, Bull, Bear, and Custom scenarios. Every scenario table must display its explicit numerical assumptions (revenue growth %, COGS margin shock %, OpEx change %, cash outflow shock, and interest-rate shock in basis points) alongside explicit PASS / BREACH badges for EVERY covenant attached to the entity’s debt facilities—not just one or two hardcoded ratios. For instance, in a realistic Bear stress case (-12% revenue, +4% COGS margin shock, +150 bps interest shock), a borrower that held comfortable Base-case headroom can breach Leverage (Net Debt/EBITDA), Interest Coverage, and Minimum Liquidity simultaneously—giving the Audit Committee clear quantitative evidence for refinancing action.'
        ]
      }
    ],
    faqs: [
      {
        question: 'What is the going-concern look-forward period under IFRS vs. US GAAP?',
        answer: 'IAS 1.26 requires at least 12 months from the reporting period end date, whereas ASC 205-40 (US GAAP) and ISA (UK) 570 require at least 12 months from the date the financial statements are issued or approved.'
      },
      {
        question: 'Does a covenant breach automatically mean the company is not a going concern?',
        answer: 'No. A covenant breach is a major indicator requiring ISA 570 evaluation, 12-month cash-flow forecasting, and verification of post-period waivers or refinancing commitments before concluding whether a material uncertainty exists.'
      }
    ]
  },
  {
    slug: 'cut-off-testing-unrecorded-liabilities-ias-2-nrv',
    title: 'Cut-Off Testing, Search for Unrecorded Liabilities & IAS 2 Inventory NRV Write-Downs',
    metaTitle: 'Cut-Off Testing, Unrecorded Liabilities & IAS 2 NRV | CalcuAudit',
    metaDescription: 'Execute year-end revenue cut-off, search for unrecorded liabilities with split GL accounts, and IAS 2 / ASC 330 inventory NRV write-downs cleanly.',
    category: 'Substantive Fieldwork',
    standardsCited: ['IFRS 15.31', 'IAS 2.9', 'IAS 37', 'ASC 606', 'ASC 330-10', 'FRS 102 §13'],
    readingMinutes: 8,
    updatedDate: '2026-04-01',
    primaryKeyword: 'search for unrecorded liabilities audit',
    secondaryKeywords: ['revenue cutoff testing IFRS 15', 'IAS 2 inventory NRV write down', 'cash window dressing reversal', 'split GL expense accrual'],
    searchIntent: 'Informational / Practitioner',
    ctaRoute: 'audit',
    ctaLabel: 'Open Substantive Testing Suite',
    summary: 'Step-by-step audit execution for year-end revenue cut-off, post-period cash window-dressing reversals, IAS 2 NRV write-downs on Cost of Sales, and multi-account unrecorded supplier liability accruals.',
    sections: [
      {
        heading: '1. Revenue & Cash Cut-Off Testing (IFRS 15 / ASC 606)',
        paragraphs: [
          'Year-end cut-off errors rank among the top drivers of overstated revenue and artificially inflated cash balances. To test revenue cut-off, auditors select a sample of sales invoices and shipping bills of lading spanning 5 to 10 business days before and after period end. Under IFRS 15.31 and ASC 606-10-25, revenue may only be recognized when control transfers to the customer (typically upon delivery or FOB shipping-point dispatch). Any invoice billed before period end for goods physically dispatched in the new fiscal period must be reversed (Dr Revenue / Cr Trade Receivables, with corresponding inventory and COGS restoration where applicable).',
          'Cash cut-off testing inspects bank statements for the first 10 business days after year-end alongside outstanding deposit-in-transit schedules. Holding the cash receipts ledger open into the new period ("window-dressing") artificially inflates Unrestricted Cash and masks bank covenant breaches. Reversing window-dressed receipts (Dr Trade Receivables / Cr Cash) immediately restores true year-end liquidity and updates the gross receivables base prior to IFRS 9 ECL testing.'
        ]
      },
      {
        heading: '2. IAS 2 / ASC 330 Inventory Net Realizable Value (NRV) Write-Downs',
        paragraphs: [
          'Under IAS 2.9 and ASC 330-10-35, inventories must be measured at the lower of cost and Net Realizable Value (estimated selling price in the ordinary course of business less estimated costs of completion and costs necessary to make the sale). For perishable, seasonal, fashion retail, or fast-obsolescence technology inventories, physical inspection and post-year-end selling-price tests identify damaged or slow-moving lots whose carrying cost exceeds net realizable value.',
          'Under IAS 2.34, the write-down to NRV is recognized immediately as an expense in Cost of Sales (Dr Cost of Sales / Cr Inventory)—never hidden inside Other Operating Expenses where it would artificially inflate Gross Profit and Gross Margin %.'
        ],
        formula: 'NRV = Estimated Selling Price - Estimated Completion Costs - Estimated Selling Costs | Write-Down = Max(0, Carrying Cost - NRV)'
      },
      {
        heading: '3. Search for Unrecorded Liabilities & Exact Multi-Line GL Posting',
        paragraphs: [
          'The Search for Unrecorded Liabilities tests completeness of Trade Payables and Accrued Liabilities by examining post-year-end cash disbursements and unpaid vendor invoices received after period end. Any invoice for utilities, logistics, freight, or professional services consumed on or before the reporting date must be accrued.',
          'Crucially, audit entries must post to the exact underlying cost accounts rather than dumping the entire accrual into one generic expense bucket. For instance, at synthetic HarborView Retail Ltd (GBP), if December invoices comprise £48,000 of inbound distribution freight and £27,000 of store electricity, the balanced journal entry posts Dr Cost of Sales — Freight £48,000 + Dr Store Utilities Expense £27,000 / Cr Trade Payables £75,000. Preserving line-level account splits keeps departmental gross margin analytics and the Fixed Trial Balance 100% reconciled.'
        ],
        workedExample: {
          title: 'Balanced Multi-Line Unrecorded Liabilities Entry — HarborView Retail Ltd (GBP)',
          rows: [
            { label: 'Dr Cost of Sales — Inbound Freight', value: '£48,000.00' },
            { label: 'Dr Operating Expenses — Store Utilities', value: '£27,000.00' },
            { label: 'Cr Trade Payables', value: '£75,000.00' },
            { label: 'Double-Entry Check (Total Debits = Total Credits)', value: '£75,000.00 = £75,000.00 (Balanced)' }
          ],
          takeaway: 'Exact multi-line account splits keep departmental analytics, gross margin, and fixed trial balance totals 100% consistent.'
        }
      }
    ],
    faqs: [
      {
        question: 'Where should IAS 2 inventory NRV write-downs be recorded on the Income Statement?',
        answer: 'IAS 2.34 requires inventory write-downs to NRV to be recognized in Cost of Sales in the period the write-down occurs (Dr Cost of Sales / Cr Inventory).'
      },
      {
        question: 'How far after year-end should auditors search for unrecorded liabilities?',
        answer: 'Typically from the balance sheet date through the date of the auditor’s report, focusing intensively on all disbursements and unpaid invoices above the Clearly Trivial Threshold during the first 30 to 60 days post-year-end.'
      }
    ]
  },
  {
    slug: 'interactive-sample-audit-report',
    title: 'Interactive Multi-Company Sample Audit & Financial Health Report (USD, EUR, GBP)',
    metaTitle: 'Interactive Sample Audit Report | CalcuAudit',
    metaDescription: 'Explore live, deterministic statutory audit & financial health reports computed in-browser across USD, EUR, and GBP companies and 6 accounting frameworks.',
    category: 'Live Sample Report',
    standardsCited: ['IFRS', 'US GAAP', 'UK FRS 102', 'German HGB', 'French PCG', 'IFRS for SMEs', 'ISA 320', 'ISA 450', 'ISA 570', 'ISA 705'],
    readingMinutes: 10,
    updatedDate: '2026-04-01',
    primaryKeyword: 'interactive sample statutory audit report',
    secondaryKeywords: ['fixed trial balance example', 'four basis financial statement comparison', 'multi framework audit workbench', 'CalcuAudit live demo report'],
    searchIntent: 'Commercial Investigation',
    ctaRoute: 'audit',
    ctaLabel: 'Launch Universal Audit Workbench',
    isLiveSampleReport: true,
    summary: 'Inspect live-computed statutory audit and financial health outputs generated directly in your browser by CalcuAudit’s universal Decimal.js engine—switch between three synthetic companies (USD, EUR, GBP) and all six accounting frameworks.',
    sections: [
      {
        heading: '1. Live Universal Engine Demonstration (Zero Hardcoded Dataset Assumptions)',
        paragraphs: [
          'Every figure displayed in the interactive report selector below is computed live in your browser by CalcuAudit’s single-source-of-truth universal Decimal.js engine. Switch between three synthetic enterprises—Meridian Freight & Ports Corp. (USD, leveraged maritime logistics), Kestrel Precision Manufacturing GmbH (EUR, European industrial manufacturer), and HarborView Retail Ltd (GBP, debt-free UK multi-store retailer)—and toggle seamlessly across all six supported regimes (IFRS + ISA, US GAAP + AICPA/PCAOB, UK FRS 102 + ISA UK, German HGB + IDW, French PCG + NEP, and IFRS for SMEs).',
          'Notice how cleanly the four explicit bases separate management’s unadjusted ledger from client-booked adjustments and pro-forma audit adjustments: Client Draft, Post-Booked, Fully Adjusted (Pro-Forma), and Audit-Risk (Pro-Forma). Every covenant test runs independently inside each basis, every ratio guards against zero denominators and negative equity, and the runtime Reconciliation Gate verifies 100% double-entry balance before any report can be exported.'
        ]
      },
      {
        heading: '2. What This Interactive Reference Proves About Deterministic Audit Software',
        paragraphs: [
          'Testing multiple companies across currencies and capital structures highlights edge cases that break single-company spreadsheets: (1) debt-free entities cleanly display "No covenants entered" and "n/m" for Interest Coverage rather than inventing synthetic thresholds, (2) framework-aware waiver logic distinguishes IAS 1.76 (IFRS) from ASC 470-10-45-11 (US GAAP) automatically, (3) zero-plug double-entry posting guarantees asset write-downs never inflate liabilities, and (4) applying AJEs in any order yields byte-identical financial statements.'
        ],
        bulletPoints: [
          'Four explicit reporting bases computed deterministically from a single Decimal.js ledger engine.',
          'Six full reporting frameworks with dynamic standard citations and framework-specific debt waiver rules.',
          'Runtime Reconciliation Gate verifying Assets = Liabilities + Equity, Current Liabilities <= Total Liabilities, and zero NaN/Infinity values.',
          'Upload your own CSV, TSV, Excel, or PDF Trial Balance in the Audit Suite to run the exact same engine locally in your browser.'
        ]
      }
    ],
    faqs: [
      {
        question: 'Are Meridian Freight, Kestrel Manufacturing, and HarborView Retail real companies?',
        answer: 'No. They are fictionalized synthetic enterprises spanning USD, EUR, and GBP created purely to demonstrate CalcuAudit’s universal multi-currency, multi-framework calculation engine.'
      },
      {
        question: 'Can I upload my own Trial Balance CSV, Excel, or Audit Pack PDF?',
        answer: 'Yes. Open the CalcuAudit Financial Analysis or Audit Suite to upload any entity’s Trial Balance—in any chart of accounts, currency, scale, or language—and run the exact same engine locally in your browser.'
      }
    ]
  },
  {
    slug: 'bank-reconciliation-fraud-indicators-audit',
    title: 'Bank Reconciliation & Fraud Indicators: Window-Dressing, Kiting & Stale Cheques (ISA 240 & IAS 7)',
    metaTitle: 'Bank Reconciliation & Fraud Indicators Guide | CalcuAudit',
    metaDescription: 'Audit bank reconciliations under ISA 240, ISA 505, and IAS 7.48: detect cash window-dressing, cheque kiting, stale cheques, and restricted cash.',
    category: 'Cash & Fraud Detection',
    standardsCited: ['ISA 240', 'ISA 505', 'IAS 1.66', 'IAS 7.48', 'ASC 230-10-50-7', 'AU-C 240'],
    readingMinutes: 9,
    updatedDate: '2026-04-01',
    primaryKeyword: 'bank reconciliation fraud indicators audit',
    secondaryKeywords: ['cash window dressing audit adjustment', 'check kiting interbank transfer schedule', 'stale outstanding checks audit', 'restricted cash IAS 7.48 vs IAS 1.66'],
    searchIntent: 'Informational / Practitioner',
    ctaRoute: 'audit',
    ctaLabel: 'Open Cash & ISA 240 Anomaly Engine',
    summary: 'Master substantive cash procedures under ISA 505 and ISA 240: verify direct bank confirmations, uncover year-end cash window-dressing and cheque kiting, resolve stale cheques over 180 days, and separate unrestricted from restricted cash.',
    sections: [
      {
        heading: '1. Why Cash Is Always a Presumed High-Risk Area Under ISA 240',
        paragraphs: [
          'Cash is the most liquid asset on the balance sheet and the primary target of both misappropriation (lapping, skimming, fictitious vendor disbursements) and fraudulent financial reporting (holding cash receipts journals open after year-end to pass bank liquidity covenants or overstate Quick Ratio). Under ISA 505 (External Confirmations) and ISA 240 (The Auditor’s Responsibilities Relating to Fraud), auditors never rely on client-provided PDF bank statements alone; they obtain independent direct confirmations from every depository institution—covering operating accounts, payroll accounts, escrow accounts, credit facilities, and zero-balance accounts closed during the year.',
          'A clean bank reconciliation must bridge independently from the bank-confirmed balance to the General Ledger cash balance via two strictly bounded reconciling categories: genuine Deposits in Transit (cash received and deposited on or before period end that clears the bank within 1–3 business days) and genuine Outstanding Cheques / EFTs (payments issued and released to payees on or before period end that clear promptly in the new period). Any reconciling item that fails prompt post-year-end bank clearing is an immediate fraud or cut-off red flag.'
        ],
        bulletPoints: [
          'Direct Bank Confirmation (ISA 505): Verify account balances, credit lines, compensating balance restrictions, pledged collateral, and authorized signatories directly with the bank.',
          'Cut-Off Bank Statement Testing: Trace 100% of material Deposits in Transit and Outstanding Cheques to actual clearing dates in the first 7–10 business days of the new period.',
          'Interbank Transfer Schedule: Examine all transfers between company bank accounts spanning 5 business days before and after year-end to detect cheque kiting.',
          'Restricted Cash Segregation: Distinguish unrestricted operating cash (Current Assets) from legally restricted collateral or litigation escrow (>12 months -> Non-Current Assets per IAS 1.66, disclosed per IAS 7.48).'
        ]
      },
      {
        heading: '2. Detecting Cash Window-Dressing, Cheque Kiting & Stale Cheques',
        paragraphs: [
          'Cash window-dressing occurs in two classic forms: (a) holding the cash receipts ledger open into January so customer wires received on January 3–5 are booked as December 31 "Deposits in Transit," artificially inflating year-end Unrestricted Cash and lowering Trade Receivables; and (b) printing supplier cheques on December 30, booking Cr Cash / Dr Trade Payables to shrink current liabilities, and then locking the cheques in a desk drawer until mid-January ("held cheques"). Reversing window-dressed receipts (Dr Trade Receivables / Cr Cash) and held cheques (Dr Cash / Cr Trade Payables) restores accurate cut-off and frequently exposes hidden covenant breaches.',
          'Cheque kiting exploits bank clearing float between two or more company bank accounts: a cheque drawn on Bank A on December 30 is deposited in Bank B on December 31 and recorded as a receipt in Bank B before the disbursement is recorded in Bank A, double-counting the same cash balance at year-end. An Interbank Transfer Schedule comparing four dates—Disbursement Date per Books, Disbursement Date per Bank, Receipt Date per Books, and Receipt Date per Bank—instantly catches kiting whenever the book receipt falls in Year 1 while the book disbursement falls in Year 2.',
          'Stale cheques—outstanding cheques uncashed for more than 180 days (6 months)—typically represent duplicate payments, unclaimed vendor balances, or voided payments never reversed in the GL. Unless subject to statutory unclaimed-property escheatment liabilities, stale cheques require an adjusting entry (Dr Cash / Cr Trade Payables or Accrued Unclaimed Liabilities) so the bank reconciliation carries zero aged clutter.'
        ],
        formula: 'True Adjusted GL Cash = Confirmed Bank Balance + Valid Deposits in Transit - Valid Outstanding Cheques + Stale Cheque Reversals - Window-Dressed Receipts'
      },
      {
        heading: '3. Worked Example: Substantive Bank Reconciliation Audit (HarborView Retail Ltd — GBP)',
        paragraphs: [
          'Consider synthetic UK retailer HarborView Retail Ltd (GBP) at December 31. The General Ledger reports Unrestricted Operating Cash of £1,420,000, while the direct bank confirmation reports £1,295,000. Tracing the client’s bank reconciliation to the January 1–10 cut-off bank statement reveals: (1) £95,000 of genuine December 31 card-terminal settlements that cleared on January 2 (valid Deposit in Transit); (2) £140,000 of wholesale customer BACS receipts actually received on January 4 that management backdated into December 31 (cash window-dressing); (3) £72,000 of valid December 29 supplier payments that cleared January 3; and (4) £38,000 of stale cheques aged 9–14 months never presented.',
          'Additionally, the direct bank confirmation discloses a £250,000 landlord lease-deposit escrow locked for the remaining 4 years of the flagship store lease, currently misclassified inside Current Unrestricted Cash. Auditing the reconciliation produces two distinct entries: first, reversing the £140,000 window-dressed receipt (Dr Trade Receivables / Cr Cash) and restoring £38,000 of stale cheques (Dr Cash / Cr Accrued Unclaimed Liabilities), leaving Adjusted Operating Cash at £1,318,000; second, reclassifying the £250,000 long-term escrow out of Current Assets into Non-Current Restricted Cash under IAS 1.66 (with IAS 7.48 footnote disclosure), leaving true Unrestricted Current Cash at £1,068,000.'
        ],
        workedExample: {
          title: 'Substantive Bank Reconciliation Proof — HarborView Retail Ltd (GBP)',
          rows: [
            { label: 'Direct Bank Confirmation Balance (Operating Account)', value: '£1,295,000.00' },
            { label: 'Add: Valid Deposits in Transit (Cleared Jan 2)', value: '+£95,000.00' },
            { label: 'Less: Valid Outstanding Cheques (Cleared Jan 3)', value: '(£72,000.00)' },
            { label: 'True Adjusted Operating Cash Balance (Reconciled)', value: '£1,318,000.00' },
            { label: 'Client Unadjusted GL Operating Cash', value: '£1,420,000.00' },
            { label: 'Audit Adjustment 1: Reverse Window-Dressed Jan 4 Receipts', value: '(£140,000.00)' },
            { label: 'Audit Adjustment 2: Reclassify Stale Cheques (>180 Days)', value: '+£38,000.00' },
            { label: 'Reconciled Operating Cash After Cut-Off & Stale Cheques', value: '£1,318,000.00 (Variance £0.00)' },
            { label: 'Less: Non-Current Lease Escrow Reclassification (IAS 1.66)', value: '(£250,000.00)' },
            { label: 'Final Unrestricted Current Cash (Covenant & Liquidity Base)', value: '£1,068,000.00' }
          ],
          takeaway: 'Every reconciling item must be vouched to post-period bank clearing dates, and restricted cash (>12 months) must be removed from Current Assets before testing liquidity covenants.'
        }
      },
      {
        heading: '4. Connecting Bank Reconciliation Findings to ISA 240 Journal Testing',
        paragraphs: [
          'Whenever bank cut-off testing reveals backdated receipts or unusual manual cash adjustments, ISA 240.32 requires expanding journal entry testing across the entire general ledger. Auditors should scan for manual entries posted directly to Cash outside the sub-ledger, weekend or after-hours postings near period end, round-amount transfers just below authorization limits, and entries posted by senior finance executives with override privileges. CalcuAudit’s ISA 240 Journal Tester and Benford / IQR Anomaly Scanner run deterministically across any uploaded ledger so auditors can cross-check cash anomalies against broader journal behavior.'
        ]
      }
    ],
    faqs: [
      {
        question: 'How do auditors prove a Deposit in Transit is genuine and not window-dressing?',
        answer: 'By vouching the deposit slip and bank clearing date on the post-year-end cut-off bank statement. Genuine deposits in transit normally clear within 1–3 business days; wires initiated by customers in January are window-dressing and must be reversed.'
      },
      {
        question: 'What is the difference between IAS 1.66 and IAS 7.48 for restricted cash?',
        answer: 'IAS 1.66 governs balance sheet classification—cash restricted from being exchanged or used to settle a liability for at least 12 months after the reporting period MUST be classified as Non-Current. IAS 7.48 governs footnote disclosure of significant cash balances not available for use by the group.'
      },
      {
        question: 'When should an outstanding cheque be treated as stale in an audit?',
        answer: 'Cheques remaining uncashed for more than 180 days (6 months) are generally considered stale-dated and must be investigated for duplicate payments, unrecorded voids, or statutory unclaimed-property liabilities.'
      }
    ]
  }
];

export function getGuideBySlug(slug: string): SeoGuideArticle | undefined {
  const exact = SEO_GUIDES.find((g) => g.slug === slug);
  if (exact) return exact;
  if (slug.startsWith('sample-audit-report')) {
    return SEO_GUIDES.find((g) => g.slug === 'interactive-sample-audit-report');
  }
  return undefined;
}
