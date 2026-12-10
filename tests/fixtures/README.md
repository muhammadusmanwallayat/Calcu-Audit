# CalcuAudit Synthetic Test Fixtures (F1–F10)

Every fixture below is **100% synthetic** and isolated strictly inside `/tests/fixtures/`. None of these entity names, account numbers, balances, or thresholds appear in production calculation code under `/src/`.

| ID | Entity | Currency / Scale | CoA Scheme & Sign | Framework | Key Scenario Tested | Draft PBT | Fully Adj. PBT | Total Assets (Adj.) | Closing Equity (Adj.) | Debt Reclass (Draft -> Adj.) |
|---|---|---|---|---|---|---:|---:|---:|---:|---:|
| **F1** | Alpine Advisory Ltd | USD / units | 4-digit, Dr/Cr | IFRS + ISA | Clean profitable firm; zero debt, zero covenants (`"No covenants entered"`), zero AJEs | 360,000 | 360,000 | 790,000 | 650,000 | 0 -> 0 |
| **F2** | Helios BioLabs Inc. | USD / units | 3-digit, Dr/Cr | IFRS + ISA | Loss-making (`PBT < 0`); materiality auto-fallback to Revenue (`5,000`), ETR `"n/m"` | -1,250,000 | -1,250,000 | 2,200,000 | 950,000 | 0 -> 0 |
| **F3** | Kestrel Precision Manufacturing GmbH | EUR / units | German/EN 4-digit, Dr/Cr | IFRS + ISA | Heavy inventory + IAS 2 NRV write-down (`-350,000`), DIO recalculated | 880,000 | 530,000 | 9,050,000 | 4,910,000 | 0 -> 0 |
| **F4** | CloudPulse Analytics Inc. | USD / units | 4-digit, Dr/Cr | IFRS + ISA | High-margin SaaS with Contract Liabilities (`1,500,000`) & booked IAS 38 dev write-off (`-400,000`) | 1,500,000 | 1,100,000 | 4,500,000 | 2,600,000 | 0 -> 0 |
| **F5** | HarborView Retail Ltd | GBP / units | 4-digit, Dr/Cr | IFRS + ISA | Booked revenue cut-off (`-180,000`) + 4-line split unrecorded liabilities (`-140,000`) | 820,000 | 500,000 | 4,270,000 | 1,545,000 | 0 -> 0 |
| **F6** | Meridian Freight & Ports Corp. | USD / units | 4-digit + suffix (`2510-A`, `2520-B`) | IFRS + ISA | 2 distinct loans & 3 covenants; Loan A breaches ONLY in Pro-Forma (`3,000,000` reclassed); Loan B (`2,000,000`) stays Non-Current | 1,800,000 | 1,800,000 | 11,700,000 | 5,200,000 | 0 -> 3,000,000 |
| **F7** | Continental MedDevices B.V. | EUR / units | 5-digit (`10100`–`80100`) | US GAAP + PCAOB | `ASC 326 CECL` top-up (`-150,000`) + **`ASC 470-10-45-11` pre-issuance waiver keeps debt Non-Current** | 800,000 | 650,000 | 6,850,000 | 3,450,000 | 0 -> 0 |
| **F8** | Thames Heritage Estates plc | GBP / units | 6-digit (`100100`–`800100`) | UK FRS 102 + ISA (UK) | Non-calendar year-end `2025-06-30` (`FYE-2025-06-30`), real estate profile | 1,150,000 | 1,150,000 | 11,950,000 | 6,920,000 | 0 -> 0 |
| **F9** | Soluciones Ibéricas S.A. | EUR / **thousands** | Spanish PGC 3-digit, `debit_positive` with `(1,250)` parens | IFRS + ISA | Multilingual Spanish keyword mapping + `thousands` multiplier (`x1,000`) + parentheses negative parser | 550,000 | 550,000 | 3,150,000 | 1,830,000 | 0 -> 0 |
| **F10** | Vanguard ColdChain Logistics Inc. | USD / units | 4-digit, Dr/Cr | IFRS + ISA | Regression fixture matching every legacy expectation (`1,960,000` PBT, `-190,000` WC, `0.98x` CR, `5.32x` IC) | 3,000,000 | 1,960,000 | 21,860,000 | 11,160,000 | 0 -> 6,000,000 |

## Running the Test Suite

```bash
npx --yes tsx --test tests/universalInvariants.test.ts
```

Or open `/self-test` in the running CalcuAudit web application to run all 10 fixtures and all 11 invariants live in the browser.
