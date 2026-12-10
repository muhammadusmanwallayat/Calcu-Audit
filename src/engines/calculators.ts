import Decimal from 'decimal.js';
import { formatMoney, formatNumber, convertCurrency, type ExchangeRateSnapshot } from './currency';

export type CalculatorCategory =
  | 'Freelancing & Platform Fees'
  | 'Loans & Personal Finance'
  | 'Business & Financial Performance'
  | 'Website & SaaS Business'
  | 'Other Financial Tools';

export interface CalculatorField {
  key: string;
  label: string;
  type: 'number' | 'select' | 'text';
  unit?: string;
  placeholder?: string;
  helper?: string;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
  options?: { value: string; label: string }[];
}

export interface CalculatorOutputMetric {
  label: string;
  value: string;
  rawValue: number | null;
  highlight?: boolean;
  sublabel?: string;
}

export interface CalculatorResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  primaryMetric?: CalculatorOutputMetric;
  metrics: CalculatorOutputMetric[];
  steps: string[];
  interpretation: string;
  chartData?: Record<string, string | number>[];
  chartKeys?: { key: string; label: string; color: string }[];
  tableHeaders?: string[];
  tableRows?: (string | number)[][];
}

export interface CalculatorDefinition {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  category: CalculatorCategory;
  supportsCurrency: boolean;
  description: string;
  formulaLabel: string;
  formulaText: string;
  fields: CalculatorField[];
  exampleInputs: Record<string, string | number>;
  faqs: { q: string; a: string }[];
  compute: (
    inputs: Record<string, string | number>,
    currency: string,
    fxSnapshot?: ExchangeRateSnapshot | null
  ) => CalculatorResult;
}

function parseDec(
  inputs: Record<string, string | number>,
  key: string,
  label: string,
  opts?: { required?: boolean; min?: number; max?: number; allowZero?: boolean; allowNegative?: boolean }
): { value: Decimal | null; error?: string } {
  const raw = inputs[key];
  if (raw === '' || raw === undefined || raw === null) {
    if (opts?.required !== false) {
      return { value: null, error: `${label} is required.` };
    }
    return { value: new Decimal(0) };
  }
  const str = String(raw).trim();
  if (str === '' || isNaN(Number(str))) {
    return { value: null, error: `${label} must be a valid number.` };
  }
  let d: Decimal;
  try {
    d = new Decimal(str);
  } catch {
    return { value: null, error: `${label} must be a valid decimal number.` };
  }
  if (!d.isFinite()) {
    return { value: null, error: `${label} must be finite.` };
  }
  if (opts?.allowNegative === false && d.lt(0)) {
    return { value: null, error: `${label} cannot be negative.` };
  }
  if (opts?.allowZero === false && d.eq(0)) {
    return { value: null, error: `${label} must be greater than zero.` };
  }
  if (opts?.min !== undefined && d.lt(opts.min)) {
    return { value: null, error: `${label} must be at least ${opts.min}.` };
  }
  if (opts?.max !== undefined && d.gt(opts.max)) {
    return { value: null, error: `${label} must not exceed ${opts.max}.` };
  }
  return { value: d };
}

function fail(errors: string[]): CalculatorResult {
  return {
    valid: false,
    errors,
    warnings: [],
    metrics: [],
    steps: [],
    interpretation: '',
  };
}

export const CALCULATORS: CalculatorDefinition[] = [
  // 1. Freelance Hourly Rate Calculator
  {
    id: 'freelance-hourly-rate',
    slug: 'freelance-hourly-rate',
    name: 'Freelance Hourly Rate Calculator',
    shortName: 'Freelance Hourly Rate',
    category: 'Freelancing & Platform Fees',
    supportsCurrency: true,
    description:
      'Compute a sustainable gross billable hourly rate covering target net income, overhead expenses, effective tax burden, billable utilisation, and non-working weeks.',
    formulaLabel: 'Required Hourly Rate',
    formulaText: 'Hourly Rate = [(Target Net Income / (1 − Tax Rate)) + Annual Overhead] / (Billable Hours/Week × Working Weeks/Year)',
    fields: [
      { key: 'targetNetIncome', label: 'Target Annual Net Income', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'annualOverhead', label: 'Annual Business Expenses & Overhead', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'taxRate', label: 'Effective Tax & Self-Employment Rate', type: 'number', unit: '%', min: 0, max: 85, required: true },
      { key: 'billableHoursPerWeek', label: 'Billable Hours per Week', type: 'number', unit: 'hrs', min: 1, max: 80, required: true },
      { key: 'workingWeeksPerYear', label: 'Working Weeks per Year', type: 'number', unit: 'wks', min: 1, max: 52, required: true },
    ],
    exampleInputs: {
      targetNetIncome: 85000,
      annualOverhead: 12000,
      taxRate: 28,
      billableHoursPerWeek: 28,
      workingWeeksPerYear: 46,
    },
    faqs: [
      {
        q: 'Why does the calculator use billable hours instead of 40 hours per week?',
        a: 'Independent professionals typically spend 25%–35% of work time on unbilled admin, client acquisition, invoicing, and training. Pricing on realistic billable hours avoids under-earning.',
      },
      {
        q: 'How are taxes factored into the gross target?',
        a: 'Net income is grossed up by dividing by (1 − Effective Tax Rate) before adding deductible annual business overhead.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const net = parseDec(inputs, 'targetNetIncome', 'Target Annual Net Income', { allowNegative: false });
      const overhead = parseDec(inputs, 'annualOverhead', 'Annual Business Expenses', { allowNegative: false });
      const tax = parseDec(inputs, 'taxRate', 'Effective Tax Rate', { min: 0, max: 85 });
      const hrs = parseDec(inputs, 'billableHoursPerWeek', 'Billable Hours per Week', { min: 1, max: 80 });
      const wks = parseDec(inputs, 'workingWeeksPerYear', 'Working Weeks per Year', { min: 1, max: 52 });
      [net, overhead, tax, hrs, wks].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const taxDec = tax.value!.div(100);
      const preTaxProfitNeeded = net.value!.div(new Decimal(1).minus(taxDec));
      const grossRevenueNeeded = preTaxProfitNeeded.plus(overhead.value!);
      const annualBillableHours = hrs.value!.mul(wks.value!);
      const hourlyRate = grossRevenueNeeded.div(annualBillableHours);
      const dayRate = hourlyRate.mul(8);
      const taxProvision = preTaxProfitNeeded.minus(net.value!);

      if (hrs.value!.gt(35)) {
        warnings.push('Assuming more than 35 billable hours/week leaves minimal capacity for administration, proposals, and downtime.');
      }
      if (wks.value!.gt(48)) {
        warnings.push('Scheduling over 48 working weeks/year leaves fewer than 4 weeks for holidays, illness, or unpaid gaps.');
      }

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Minimum Billable Hourly Rate',
          value: formatMoney(hourlyRate, currency),
          rawValue: hourlyRate.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Equivalent 8-hour day rate: ${formatMoney(dayRate, currency)}`,
        },
        metrics: [
          { label: 'Required Gross Revenue', value: formatMoney(grossRevenueNeeded, currency), rawValue: grossRevenueNeeded.toDecimalPlaces(2).toNumber() },
          { label: 'Pre-Tax Profit Required', value: formatMoney(preTaxProfitNeeded, currency), rawValue: preTaxProfitNeeded.toDecimalPlaces(2).toNumber() },
          { label: 'Estimated Tax Provision', value: formatMoney(taxProvision, currency), rawValue: taxProvision.toDecimalPlaces(2).toNumber() },
          { label: 'Annual Billable Hours', value: `${formatNumber(annualBillableHours, 0)} hrs`, rawValue: annualBillableHours.toNumber() },
        ],
        steps: [
          `1. Gross-up net income for tax: ${formatMoney(net.value!, currency)} ÷ (1 − ${tax.value!}%) = ${formatMoney(preTaxProfitNeeded, currency)}.`,
          `2. Add deductible annual overhead: ${formatMoney(preTaxProfitNeeded, currency)} + ${formatMoney(overhead.value!, currency)} = ${formatMoney(grossRevenueNeeded, currency)}.`,
          `3. Total annual billable capacity: ${hrs.value!} hrs/wk × ${wks.value!} wks = ${annualBillableHours.toFixed(0)} hrs.`,
          `4. Minimum billable hourly rate: ${formatMoney(grossRevenueNeeded, currency)} ÷ ${annualBillableHours.toFixed(0)} hrs = ${formatMoney(hourlyRate, currency)}/hr.`,
        ],
        interpretation: `To take home ${formatMoney(net.value!, currency)} net after ${tax.value!}% tax and ${formatMoney(overhead.value!, currency)} in overhead, you must invoice at least ${formatMoney(hourlyRate, currency)} per billable hour across ${annualBillableHours.toFixed(0)} annual billable hours.`,
        chartData: [
          { name: 'Net Income', amount: net.value!.toDecimalPlaces(2).toNumber() },
          { name: 'Tax Provision', amount: taxProvision.toDecimalPlaces(2).toNumber() },
          { name: 'Overhead', amount: overhead.value!.toDecimalPlaces(2).toNumber() },
        ],
        chartKeys: [{ key: 'amount', label: `Revenue Allocation (${currency})`, color: '#1E3A8A' }],
      };
    },
  },

  // 2. Freelance Project Price Calculator
  {
    id: 'freelance-project-price',
    slug: 'freelance-project-price',
    name: 'Freelance Project Price Calculator',
    shortName: 'Project Price',
    category: 'Freelancing & Platform Fees',
    supportsCurrency: true,
    description:
      'Price fixed-scope client engagements with labour estimates, direct subcontractor/software costs, scope-creep contingency buffer, and target profit markup.',
    formulaLabel: 'Recommended Fixed Project Quote',
    formulaText: 'Quote = [(Estimated Hours × Hourly Rate) + Direct Costs] × (1 + Contingency%) × (1 + Margin%)',
    fields: [
      { key: 'estimatedHours', label: 'Estimated Project Hours', type: 'number', unit: 'hrs', min: 0.5, required: true },
      { key: 'hourlyRate', label: 'Base Hourly Rate', type: 'number', unit: 'currency', min: 1, required: true },
      { key: 'directCosts', label: 'Direct Pass-Through Costs (Software, Assets)', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'contingencyPct', label: 'Scope Risk & Revision Buffer', type: 'number', unit: '%', min: 0, max: 100, required: true },
      { key: 'profitMarkupPct', label: 'Value / Complexity Margin', type: 'number', unit: '%', min: 0, max: 200, required: true },
    ],
    exampleInputs: {
      estimatedHours: 60,
      hourlyRate: 110,
      directCosts: 450,
      contingencyPct: 15,
      profitMarkupPct: 10,
    },
    faqs: [
      {
        q: 'Why include a scope-creep contingency buffer on fixed-fee quotes?',
        a: 'Fixed-price projects transfer estimation risk to the provider. A 15%–25% buffer protects effective hourly yield against unpriced revisions and discovery complexity.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const hrs = parseDec(inputs, 'estimatedHours', 'Estimated Project Hours', { min: 0.5 });
      const rate = parseDec(inputs, 'hourlyRate', 'Base Hourly Rate', { min: 0.01 });
      const costs = parseDec(inputs, 'directCosts', 'Direct Costs', { allowNegative: false });
      const cont = parseDec(inputs, 'contingencyPct', 'Scope Risk Buffer', { min: 0, max: 100 });
      const markup = parseDec(inputs, 'profitMarkupPct', 'Value Margin', { min: 0, max: 200 });
      [hrs, rate, costs, cont, markup].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const baseLabour = hrs.value!.mul(rate.value!);
      const baseCost = baseLabour.plus(costs.value!);
      const contingencyAmt = baseCost.mul(cont.value!.div(100));
      const subtotal = baseCost.plus(contingencyAmt);
      const markupAmt = subtotal.mul(markup.value!.div(100));
      const finalQuote = subtotal.plus(markupAmt);
      const effectiveHourly = finalQuote.minus(costs.value!).div(hrs.value!);

      if (cont.value!.lt(10)) {
        warnings.push('Contingency buffer is below 10%; fixed-fee engagements carry elevated risk of effective rate erosion.');
      }

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Recommended Fixed Quote',
          value: formatMoney(finalQuote, currency),
          rawValue: finalQuote.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Effective hourly yield (ex. direct costs): ${formatMoney(effectiveHourly, currency)}/hr`,
        },
        metrics: [
          { label: 'Base Labour Cost', value: formatMoney(baseLabour, currency), rawValue: baseLabour.toDecimalPlaces(2).toNumber() },
          { label: 'Direct Costs', value: formatMoney(costs.value!, currency), rawValue: costs.value!.toDecimalPlaces(2).toNumber() },
          { label: 'Contingency Buffer', value: formatMoney(contingencyAmt, currency), rawValue: contingencyAmt.toDecimalPlaces(2).toNumber() },
          { label: 'Value Margin', value: formatMoney(markupAmt, currency), rawValue: markupAmt.toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Base labour: ${hrs.value!} hrs × ${formatMoney(rate.value!, currency)} = ${formatMoney(baseLabour, currency)}.`,
          `2. Add direct costs: ${formatMoney(baseLabour, currency)} + ${formatMoney(costs.value!, currency)} = ${formatMoney(baseCost, currency)}.`,
          `3. Apply ${cont.value!}% contingency buffer: +${formatMoney(contingencyAmt, currency)} → ${formatMoney(subtotal, currency)}.`,
          `4. Apply ${markup.value!}% value margin: +${formatMoney(markupAmt, currency)} → Final Quote ${formatMoney(finalQuote, currency)}.`,
        ],
        interpretation: `Quoting ${formatMoney(finalQuote, currency)} covers ${formatMoney(costs.value!, currency)} in direct expenses and yields an effective hourly rate of ${formatMoney(effectiveHourly, currency)}/hr if delivered within ${hrs.value!} hours.`,
      };
    },
  },

  // 3. Upwork Fee Calculator
  {
    id: 'upwork-fee',
    slug: 'upwork-fee',
    name: 'Upwork Fee Calculator',
    shortName: 'Upwork Fee',
    category: 'Freelancing & Platform Fees',
    supportsCurrency: true,
    description:
      'Calculate Upwork freelancer service fees (standard 10% flat model or custom enterprise rate), withdrawal/FX costs, net take-home pay, and the reverse invoice amount required to clear a target net.',
    formulaLabel: 'Net Payout & Reverse Gross Invoice',
    formulaText: 'Net = Gross × (1 − Fee%) − Withdrawal Fee  |  Target Gross = (Desired Net + Withdrawal Fee) / (1 − Fee%)',
    fields: [
      { key: 'invoiceAmount', label: 'Contract / Invoice Amount', type: 'number', unit: 'currency', min: 0.01, required: true },
      { key: 'serviceFeePct', label: 'Upwork Service Fee Rate', type: 'number', unit: '%', min: 0, max: 50, required: true, helper: 'Standard Upwork freelancer service fee is 10%.' },
      { key: 'withdrawalFee', label: 'Withdrawal / Transfer Fee', type: 'number', unit: 'currency', min: 0, required: true },
    ],
    exampleInputs: { invoiceAmount: 2500, serviceFeePct: 10, withdrawalFee: 0.99 },
    faqs: [
      {
        q: 'How do I bill enough on Upwork to receive an exact net amount?',
        a: 'Use the Reverse Gross to Net metric below, which divides (Desired Net + Withdrawal Fee) by (1 − Fee%) so your net payout matches your original target.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const inv = parseDec(inputs, 'invoiceAmount', 'Contract Amount', { min: 0.01 });
      const feePct = parseDec(inputs, 'serviceFeePct', 'Service Fee Rate', { min: 0, max: 50 });
      const withdraw = parseDec(inputs, 'withdrawalFee', 'Withdrawal Fee', { allowNegative: false });
      [inv, feePct, withdraw].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const feeRate = feePct.value!.div(100);
      const platformFee = inv.value!.mul(feeRate);
      const totalFees = platformFee.plus(withdraw.value!);
      const netPayout = inv.value!.minus(totalFees);
      const effectiveFeePct = totalFees.div(inv.value!).mul(100);
      const grossNeededToKeepInvoice = inv.value!.plus(withdraw.value!).div(new Decimal(1).minus(feeRate));

      if (netPayout.lte(0)) {
        warnings.push('Total platform and withdrawal fees equal or exceed the invoice amount.');
      }

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Net Freelancer Payout',
          value: formatMoney(netPayout, currency),
          rawValue: netPayout.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Effective total fee deduction: ${formatNumber(effectiveFeePct, 2)}%`,
        },
        metrics: [
          { label: 'Upwork Service Fee', value: formatMoney(platformFee, currency), rawValue: platformFee.toDecimalPlaces(2).toNumber() },
          { label: 'Withdrawal Fee', value: formatMoney(withdraw.value!, currency), rawValue: withdraw.value!.toDecimalPlaces(2).toNumber() },
          { label: 'Total Fees Deducted', value: formatMoney(totalFees, currency), rawValue: totalFees.toDecimalPlaces(2).toNumber() },
          { label: 'Invoice Needed to Net Original Amount', value: formatMoney(grossNeededToKeepInvoice, currency), rawValue: grossNeededToKeepInvoice.toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Platform service fee: ${formatMoney(inv.value!, currency)} × ${feePct.value!}% = ${formatMoney(platformFee, currency)}.`,
          `2. Add withdrawal fee: ${formatMoney(platformFee, currency)} + ${formatMoney(withdraw.value!, currency)} = ${formatMoney(totalFees, currency)}.`,
          `3. Net payout: ${formatMoney(inv.value!, currency)} − ${formatMoney(totalFees, currency)} = ${formatMoney(netPayout, currency)}.`,
          `4. To net ${formatMoney(inv.value!, currency)}, invoice (${formatMoney(inv.value!, currency)} + ${formatMoney(withdraw.value!, currency)}) ÷ (1 − ${feePct.value!}%) = ${formatMoney(grossNeededToKeepInvoice, currency)}.`,
        ],
        interpretation: `On a ${formatMoney(inv.value!, currency)} Upwork contract, you keep ${formatMoney(netPayout, currency)} (${formatNumber(new Decimal(100).minus(effectiveFeePct), 2)}%). To net the full ${formatMoney(inv.value!, currency)}, price the contract at ${formatMoney(grossNeededToKeepInvoice, currency)}.`,
      };
    },
  },

  // 4. Fiverr Fee Calculator
  {
    id: 'fiverr-fee',
    slug: 'fiverr-fee',
    name: 'Fiverr Fee Calculator',
    shortName: 'Fiverr Fee',
    category: 'Freelancing & Platform Fees',
    supportsCurrency: true,
    description:
      'Compute Fiverr seller 20% commission deductions, buyer service fees (5.5% plus small-order surcharge under $100), and the exact gig price required to clear your net earnings goal.',
    formulaLabel: 'Seller Net Earnings & Buyer Total',
    formulaText: 'Seller Net = Order × (1 − 0.20)  |  Buyer Total = Order × 1.055 (+ $3 small-order fee if Order < $100)',
    fields: [
      { key: 'orderPrice', label: 'Gig / Order Price', type: 'number', unit: 'currency', min: 5, required: true },
      { key: 'sellerFeePct', label: 'Seller Commission Rate', type: 'number', unit: '%', min: 0, max: 50, required: true, helper: 'Standard Fiverr seller fee is 20%.' },
      { key: 'buyerFeePct', label: 'Buyer Service Fee Rate', type: 'number', unit: '%', min: 0, max: 30, required: true, helper: 'Standard Fiverr buyer fee is 5.5%.' },
      { key: 'smallOrderFee', label: 'Small-Order Surcharge (if order < 100)', type: 'number', unit: 'currency', min: 0, required: true },
    ],
    exampleInputs: { orderPrice: 500, sellerFeePct: 20, buyerFeePct: 5.5, smallOrderFee: 3 },
    faqs: [
      {
        q: 'Does Fiverr take 20% on tips and gig extras?',
        a: 'Yes, Fiverr applies the 20% seller commission across the base gig price, extras, and buyer tips.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const price = parseDec(inputs, 'orderPrice', 'Gig Order Price', { min: 5 });
      const sFee = parseDec(inputs, 'sellerFeePct', 'Seller Commission Rate', { min: 0, max: 50 });
      const bFee = parseDec(inputs, 'buyerFeePct', 'Buyer Service Fee Rate', { min: 0, max: 30 });
      const smallFee = parseDec(inputs, 'smallOrderFee', 'Small-Order Surcharge', { allowNegative: false });
      [price, sFee, bFee, smallFee].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const sellerCommission = price.value!.mul(sFee.value!.div(100));
      const sellerNet = price.value!.minus(sellerCommission);
      const appliesSmallFee = price.value!.lt(100);
      const buyerFee = price.value!.mul(bFee.value!.div(100)).plus(appliesSmallFee ? smallFee.value! : 0);
      const buyerTotal = price.value!.plus(buyerFee);
      const priceToNetOriginal = price.value!.div(new Decimal(1).minus(sFee.value!.div(100)));

      return {
        valid: true,
        errors: [],
        warnings: [],
        primaryMetric: {
          label: 'Seller Net Earnings',
          value: formatMoney(sellerNet, currency),
          rawValue: sellerNet.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `List price needed to net ${formatMoney(price.value!, currency)}: ${formatMoney(priceToNetOriginal, currency)}`,
        },
        metrics: [
          { label: 'Fiverr Seller Commission', value: formatMoney(sellerCommission, currency), rawValue: sellerCommission.toDecimalPlaces(2).toNumber() },
          { label: 'Buyer Service Fee', value: formatMoney(buyerFee, currency), rawValue: buyerFee.toDecimalPlaces(2).toNumber() },
          { label: 'Total Paid by Buyer', value: formatMoney(buyerTotal, currency), rawValue: buyerTotal.toDecimalPlaces(2).toNumber() },
          { label: 'Platform Total Take', value: formatMoney(sellerCommission.plus(buyerFee), currency), rawValue: sellerCommission.plus(buyerFee).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Seller fee (${sFee.value!}%): ${formatMoney(price.value!, currency)} × ${sFee.value!}% = ${formatMoney(sellerCommission, currency)}.`,
          `2. Seller net payout: ${formatMoney(price.value!, currency)} − ${formatMoney(sellerCommission, currency)} = ${formatMoney(sellerNet, currency)}.`,
          `3. Buyer checkout fee (${bFee.value!}%${appliesSmallFee ? ` + ${formatMoney(smallFee.value!, currency)} small-order fee` : ''}): ${formatMoney(buyerFee, currency)} → Buyer pays ${formatMoney(buyerTotal, currency)}.`,
          `4. Reverse gig price to net ${formatMoney(price.value!, currency)}: ${formatMoney(price.value!, currency)} ÷ (1 − ${sFee.value!}%) = ${formatMoney(priceToNetOriginal, currency)}.`,
        ],
        interpretation: `For a ${formatMoney(price.value!, currency)} Fiverr order, you receive ${formatMoney(sellerNet, currency)} while the client pays ${formatMoney(buyerTotal, currency)} at checkout.`,
      };
    },
  },

  // 5. Loan and Amortization Calculator
  {
    id: 'loan-amortization',
    slug: 'loan-amortization',
    name: 'Loan and Amortization Calculator',
    shortName: 'Loan & Amortization',
    category: 'Loans & Personal Finance',
    supportsCurrency: true,
    description:
      'Generate exact fixed-rate loan payment schedules with decimal-safe monthly amortization, total interest cost, and optional recurring extra principal payments.',
    formulaLabel: 'Fixed Periodic Payment (PMT)',
    formulaText: 'PMT = P × [r(1 + r)^n] / [(1 + r)^n − 1], where r = Annual Rate / 12 and n = Years × 12',
    fields: [
      { key: 'principal', label: 'Loan Principal Amount', type: 'number', unit: 'currency', min: 1, required: true },
      { key: 'annualRate', label: 'Annual Interest Rate (APR)', type: 'number', unit: '%', min: 0, max: 100, required: true },
      { key: 'termYears', label: 'Loan Term', type: 'number', unit: 'years', min: 1, max: 50, required: true },
      { key: 'extraMonthly', label: 'Optional Extra Monthly Principal', type: 'number', unit: 'currency', min: 0, required: false },
    ],
    exampleInputs: { principal: 250000, annualRate: 6.25, termYears: 15, extraMonthly: 200 },
    faqs: [
      {
        q: 'How does 0% APR work in the amortization schedule?',
        a: 'When the annual interest rate is 0%, the monthly payment simplifies directly to Principal ÷ Total Months with zero interest cost.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const p = parseDec(inputs, 'principal', 'Loan Principal', { min: 1 });
      const apr = parseDec(inputs, 'annualRate', 'Annual Interest Rate', { min: 0, max: 100 });
      const yrs = parseDec(inputs, 'termYears', 'Loan Term', { min: 1, max: 50 });
      const extra = parseDec(inputs, 'extraMonthly', 'Extra Monthly Principal', { required: false, allowNegative: false });
      [p, apr, yrs, extra].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const n = Math.round(yrs.value!.mul(12).toNumber());
      const r = apr.value!.div(100).div(12);
      const basePmt = r.eq(0)
        ? p.value!.div(n)
        : p.value!.mul(r.mul(r.plus(1).pow(n))).div(r.plus(1).pow(n).minus(1));

      let balance = p.value!;
      let totalInterest = new Decimal(0);
      let monthsElapsed = 0;
      const yearlyChart: Record<string, string | number>[] = [];
      const tableRows: (string | number)[][] = [];
      let yrPrincipal = new Decimal(0);
      let yrInterest = new Decimal(0);

      for (let m = 1; m <= n && balance.gt(0.005); m++) {
        monthsElapsed = m;
        const interest = balance.mul(r);
        let principalPaid = basePmt.minus(interest).plus(extra.value!);
        if (principalPaid.gt(balance)) {
          principalPaid = balance;
        }
        balance = balance.minus(principalPaid);
        totalInterest = totalInterest.plus(interest);
        yrPrincipal = yrPrincipal.plus(principalPaid);
        yrInterest = yrInterest.plus(interest);

        if (m <= 12 || m % 12 === 0 || balance.lte(0.005)) {
          tableRows.push([
            `Month ${m}`,
            formatMoney(interest.plus(principalPaid), currency),
            formatMoney(principalPaid, currency),
            formatMoney(interest, currency),
            formatMoney(Decimal.max(0, balance), currency),
          ]);
        }
        if (m % 12 === 0 || balance.lte(0.005)) {
          yearlyChart.push({
            name: `Yr ${Math.ceil(m / 12)}`,
            Balance: Decimal.max(0, balance).toDecimalPlaces(2).toNumber(),
            Principal: yrPrincipal.toDecimalPlaces(2).toNumber(),
            Interest: yrInterest.toDecimalPlaces(2).toNumber(),
          });
          yrPrincipal = new Decimal(0);
          yrInterest = new Decimal(0);
        }
      }

      const totalPaid = p.value!.plus(totalInterest);
      const monthsSaved = n - monthsElapsed;
      if (apr.value!.gt(20)) {
        warnings.push('APR exceeds 20% — verify whether debt refinancing or accelerated repayment is advisable.');
      }

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Scheduled Monthly Payment',
          value: formatMoney(basePmt, currency),
          rawValue: basePmt.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: extra.value!.gt(0)
            ? `With ${formatMoney(extra.value!, currency)} extra: paid off in ${monthsElapsed} months (${monthsSaved} months saved)`
            : `Total ${n} monthly payments`,
        },
        metrics: [
          { label: 'Total Interest Paid', value: formatMoney(totalInterest, currency), rawValue: totalInterest.toDecimalPlaces(2).toNumber() },
          { label: 'Total Cost of Loan', value: formatMoney(totalPaid, currency), rawValue: totalPaid.toDecimalPlaces(2).toNumber() },
          { label: 'Actual Payoff Period', value: `${monthsElapsed} months`, rawValue: monthsElapsed },
          { label: 'Interest-to-Principal Ratio', value: `${formatNumber(totalInterest.div(p.value!).mul(100), 2)}%`, rawValue: totalInterest.div(p.value!).mul(100).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Monthly interest rate r = ${apr.value!}% ÷ 12 = ${formatNumber(r.mul(100), 4)}%.`,
          `2. Scheduled monthly payment (PMT) over ${n} months = ${formatMoney(basePmt, currency)}.`,
          `3. Cumulative interest across ${monthsElapsed} actual payments = ${formatMoney(totalInterest, currency)}.`,
          `4. Total repayment (Principal + Interest) = ${formatMoney(totalPaid, currency)}.`,
        ],
        interpretation: `Borrowing ${formatMoney(p.value!, currency)} at ${apr.value!}% APR requires a base payment of ${formatMoney(basePmt, currency)}/month and incurs ${formatMoney(totalInterest, currency)} in total interest.`,
        chartData: yearlyChart,
        chartKeys: [
          { key: 'Balance', label: 'Ending Balance', color: '#1E3A8A' },
          { key: 'Interest', label: 'Annual Interest', color: '#B45309' },
        ],
        tableHeaders: ['Period', 'Payment', 'Principal', 'Interest', 'Remaining Balance'],
        tableRows,
      };
    },
  },

  // 6. Debt Payoff Calculator
  {
    id: 'debt-payoff',
    slug: 'debt-payoff',
    name: 'Debt Payoff Calculator',
    shortName: 'Debt Payoff',
    category: 'Loans & Personal Finance',
    supportsCurrency: true,
    description:
      'Determine exact months to become debt-free, cumulative interest cost, and interest savings from adding extra monthly payments toward revolving credit or loan balances.',
    formulaLabel: 'Months to Debt Freedom',
    formulaText: 'N = −ln(1 − (r × Balance) / Payment) / ln(1 + r)',
    fields: [
      { key: 'balance', label: 'Current Debt Balance', type: 'number', unit: 'currency', min: 1, required: true },
      { key: 'apr', label: 'Annual Interest Rate (APR)', type: 'number', unit: '%', min: 0, max: 100, required: true },
      { key: 'monthlyPayment', label: 'Planned Monthly Payment', type: 'number', unit: 'currency', min: 1, required: true },
      { key: 'extraPayment', label: 'Additional Monthly Payment', type: 'number', unit: 'currency', min: 0, required: false },
    ],
    exampleInputs: { balance: 18500, apr: 18.9, monthlyPayment: 480, extraPayment: 150 },
    faqs: [
      {
        q: 'What happens if my monthly payment is less than monthly interest?',
        a: 'The balance will negatively amortize (grow every month). CalcuAudit explicitly blocks invalid repayment schedules and shows the minimum monthly payment needed to reduce principal.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const bal = parseDec(inputs, 'balance', 'Current Debt Balance', { min: 1 });
      const apr = parseDec(inputs, 'apr', 'Annual Interest Rate', { min: 0, max: 100 });
      const pmt = parseDec(inputs, 'monthlyPayment', 'Planned Monthly Payment', { min: 1 });
      const extra = parseDec(inputs, 'extraPayment', 'Additional Monthly Payment', { required: false, allowNegative: false });
      [bal, apr, pmt, extra].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const r = apr.value!.div(100).div(12);
      const firstMonthInterest = bal.value!.mul(r);
      const totalMonthly = pmt.value!.plus(extra.value!);

      if (totalMonthly.lte(firstMonthInterest)) {
        return fail([
          `Monthly payment (${formatMoney(totalMonthly, currency)}) must exceed first-month interest (${formatMoney(firstMonthInterest, currency)}) to ever pay off the debt.`,
        ]);
      }

      const simulate = (monthlyAmt: Decimal) => {
        let cur = bal.value!;
        let totInt = new Decimal(0);
        let months = 0;
        const pts: { name: string; Balance: number }[] = [{ name: 'M0', Balance: cur.toDecimalPlaces(2).toNumber() }];
        while (cur.gt(0.005) && months < 1200) {
          months++;
          const intr = cur.mul(r);
          let prin = monthlyAmt.minus(intr);
          if (prin.gt(cur)) prin = cur;
          cur = cur.minus(prin);
          totInt = totInt.plus(intr);
          if (months % 3 === 0 || cur.lte(0.005)) {
            pts.push({ name: `M${months}`, Balance: Decimal.max(0, cur).toDecimalPlaces(2).toNumber() });
          }
        }
        return { months, totInt, pts };
      };

      const accel = simulate(totalMonthly);
      const baselineValid = pmt.value!.gt(firstMonthInterest);
      const base = baselineValid ? simulate(pmt.value!) : null;
      const interestSaved = base ? base.totInt.minus(accel.totInt) : new Decimal(0);
      const monthsSaved = base ? base.months - accel.months : 0;

      if (accel.months >= 120) {
        warnings.push('Payoff horizon exceeds 10 years. Consider increasing monthly repayment or refinancing.');
      }

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Time to Debt Freedom',
          value: `${accel.months} months (${formatNumber(accel.months / 12, 1)} yrs)`,
          rawValue: accel.months,
          highlight: true,
          sublabel: monthsSaved > 0 ? `Saves ${monthsSaved} months and ${formatMoney(interestSaved, currency)} in interest` : 'Baseline repayment plan',
        },
        metrics: [
          { label: 'Total Monthly Outflow', value: formatMoney(totalMonthly, currency), rawValue: totalMonthly.toDecimalPlaces(2).toNumber() },
          { label: 'Total Interest Paid', value: formatMoney(accel.totInt, currency), rawValue: accel.totInt.toDecimalPlaces(2).toNumber() },
          { label: 'Total Repayment', value: formatMoney(bal.value!.plus(accel.totInt), currency), rawValue: bal.value!.plus(accel.totInt).toDecimalPlaces(2).toNumber() },
          { label: 'Interest Saved by Extra Payment', value: formatMoney(interestSaved, currency), rawValue: interestSaved.toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Monthly interest rate: ${apr.value!}% ÷ 12 = ${formatNumber(r.mul(100), 3)}%; Month 1 interest = ${formatMoney(firstMonthInterest, currency)}.`,
          `2. Total monthly payment: ${formatMoney(pmt.value!, currency)} + ${formatMoney(extra.value!, currency)} = ${formatMoney(totalMonthly, currency)}.`,
          `3. Iterative balance reduction completes in ${accel.months} months with ${formatMoney(accel.totInt, currency)} cumulative interest.`,
          base ? `4. Compared to base payment (${base.months} months, ${formatMoney(base.totInt, currency)} interest), extra payment saves ${formatMoney(interestSaved, currency)}.` : `4. Base payment alone was insufficient to cover monthly interest; extra payment makes payoff viable.`,
        ],
        interpretation: `At ${formatMoney(totalMonthly, currency)}/month, the ${formatMoney(bal.value!, currency)} balance reaches zero in ${accel.months} months with ${formatMoney(accel.totInt, currency)} in total interest.`,
        chartData: accel.pts,
        chartKeys: [{ key: 'Balance', label: 'Remaining Debt', color: '#B91C1C' }],
      };
    },
  },

  // 7. Compound Interest Calculator
  {
    id: 'compound-interest',
    slug: 'compound-interest',
    name: 'Compound Interest Calculator',
    shortName: 'Compound Interest',
    category: 'Loans & Personal Finance',
    supportsCurrency: true,
    description:
      'Model long-term wealth compounding with initial principal, recurring monthly contributions, configurable compounding frequency, and year-by-year growth schedule.',
    formulaLabel: 'Future Value with Compounding',
    formulaText: 'FV = P(1 + r/n)^(nt) + PMT × [((1 + r/n)^(nt) − 1) / (r/n)]',
    fields: [
      { key: 'initialPrincipal', label: 'Initial Principal', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'monthlyContribution', label: 'Monthly Contribution', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'annualRate', label: 'Expected Annual Return', type: 'number', unit: '%', min: -50, max: 100, required: true },
      { key: 'years', label: 'Investment Horizon', type: 'number', unit: 'years', min: 1, max: 80, required: true },
      {
        key: 'compoundingFreq',
        label: 'Compounding Frequency',
        type: 'select',
        required: true,
        options: [
          { value: '12', label: 'Monthly (12/yr)' },
          { value: '4', label: 'Quarterly (4/yr)' },
          { value: '2', label: 'Semi-Annual (2/yr)' },
          { value: '1', label: 'Annual (1/yr)' },
          { value: '365', label: 'Daily (365/yr)' },
        ],
      },
    ],
    exampleInputs: { initialPrincipal: 25000, monthlyContribution: 600, annualRate: 7.5, years: 20, compoundingFreq: '12' },
    faqs: [
      {
        q: 'How is compounding frequency applied to monthly contributions?',
        a: 'Each month uses the effective monthly rate derived from the selected nominal compounding frequency: (1 + r/n)^(n/12) − 1, ensuring exact mathematical equivalence.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const p = parseDec(inputs, 'initialPrincipal', 'Initial Principal', { allowNegative: false });
      const contrib = parseDec(inputs, 'monthlyContribution', 'Monthly Contribution', { allowNegative: false });
      const rate = parseDec(inputs, 'annualRate', 'Annual Return Rate', { min: -50, max: 100 });
      const yrs = parseDec(inputs, 'years', 'Investment Horizon', { min: 1, max: 80 });
      const freq = parseDec(inputs, 'compoundingFreq', 'Compounding Frequency', { min: 1, max: 365 });
      [p, contrib, rate, yrs, freq].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const annualNominal = rate.value!.div(100);
      const n = freq.value!;
      const effMonthlyRate = new Decimal(1).plus(annualNominal.div(n)).pow(n.div(12)).minus(1);
      const totalMonths = Math.round(yrs.value!.mul(12).toNumber());

      let balance = p.value!;
      let totalContrib = p.value!;
      const chartData: Record<string, string | number>[] = [];
      const tableRows: (string | number)[][] = [];

      for (let m = 1; m <= totalMonths; m++) {
        balance = balance.mul(new Decimal(1).plus(effMonthlyRate)).plus(contrib.value!);
        totalContrib = totalContrib.plus(contrib.value!);
        if (m % 12 === 0 || m === totalMonths) {
          const yr = Math.ceil(m / 12);
          const earned = balance.minus(totalContrib);
          chartData.push({
            name: `Yr ${yr}`,
            Contributions: totalContrib.toDecimalPlaces(2).toNumber(),
            Interest: earned.toDecimalPlaces(2).toNumber(),
          });
          tableRows.push([
            `Year ${yr}`,
            formatMoney(totalContrib, currency),
            formatMoney(earned, currency),
            formatMoney(balance, currency),
          ]);
        }
      }

      const totalInterest = balance.minus(totalContrib);
      const ear = new Decimal(1).plus(annualNominal.div(n)).pow(n).minus(1).mul(100);
      if (rate.value!.gt(15)) {
        warnings.push('Long-term returns above 15% annualized are historically aggressive; stress-test with a lower conservative rate.');
      }

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Projected Future Value',
          value: formatMoney(balance, currency),
          rawValue: balance.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Effective Annual Rate (EAR): ${formatNumber(ear, 2)}%`,
        },
        metrics: [
          { label: 'Total Contributions', value: formatMoney(totalContrib, currency), rawValue: totalContrib.toDecimalPlaces(2).toNumber() },
          { label: 'Total Compound Interest', value: formatMoney(totalInterest, currency), rawValue: totalInterest.toDecimalPlaces(2).toNumber() },
          { label: 'Growth Multiple', value: `${totalContrib.gt(0) ? formatNumber(balance.div(totalContrib), 2) : '0.00'}x`, rawValue: totalContrib.gt(0) ? balance.div(totalContrib).toDecimalPlaces(2).toNumber() : 0 },
          { label: 'Interest Share of Final Balance', value: `${balance.gt(0) ? formatNumber(totalInterest.div(balance).mul(100), 1) : '0.0'}%`, rawValue: balance.gt(0) ? totalInterest.div(balance).mul(100).toDecimalPlaces(1).toNumber() : 0 },
        ],
        steps: [
          `1. Effective annual yield (EAR) at ${rate.value!}% compounded ${n}×/yr = ${formatNumber(ear, 3)}%.`,
          `2. Effective monthly growth factor = ${formatNumber(effMonthlyRate.mul(100), 4)}%/month across ${totalMonths} months.`,
          `3. Cumulative contributions = ${formatMoney(p.value!, currency)} + (${formatMoney(contrib.value!, currency)} × ${totalMonths}) = ${formatMoney(totalContrib, currency)}.`,
          `4. Ending portfolio value = ${formatMoney(balance, currency)} (${formatMoney(totalInterest, currency)} compound earnings).`,
        ],
        interpretation: `Over ${yrs.value!} years, ${formatMoney(totalContrib, currency)} in total deposits grows to ${formatMoney(balance, currency)}, with compound returns contributing ${formatMoney(totalInterest, currency)}.`,
        chartData,
        chartKeys: [
          { key: 'Contributions', label: 'Principal & Deposits', color: '#475569' },
          { key: 'Interest', label: 'Compound Earnings', color: '#15803D' },
        ],
        tableHeaders: ['Year', 'Total Contributed', 'Compound Interest', 'Ending Balance'],
        tableRows,
      };
    },
  },

  // 8. Savings Goal Calculator
  {
    id: 'savings-goal',
    slug: 'savings-goal',
    name: 'Savings Goal Calculator',
    shortName: 'Savings Goal',
    category: 'Loans & Personal Finance',
    supportsCurrency: true,
    description:
      'Solve for the exact recurring monthly deposit required to reach a target savings milestone within a fixed timeframe given starting balance and expected yield.',
    formulaLabel: 'Required Monthly Deposit',
    formulaText: 'PMT = [Goal − Initial × (1 + r)^n] × r / [(1 + r)^n − 1]',
    fields: [
      { key: 'targetAmount', label: 'Target Savings Goal', type: 'number', unit: 'currency', min: 1, required: true },
      { key: 'currentSavings', label: 'Current Savings Balance', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'years', label: 'Time to Goal', type: 'number', unit: 'years', min: 0.25, max: 60, required: true },
      { key: 'annualYield', label: 'Expected Annual Yield (APY)', type: 'number', unit: '%', min: 0, max: 50, required: true },
    ],
    exampleInputs: { targetAmount: 100000, currentSavings: 15000, years: 5, annualYield: 4.5 },
    faqs: [
      {
        q: 'What if my current savings will already exceed the goal with interest alone?',
        a: 'The calculator detects that compounding on your existing balance already reaches the target and reports $0 required monthly contribution.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const goal = parseDec(inputs, 'targetAmount', 'Target Savings Goal', { min: 1 });
      const cur = parseDec(inputs, 'currentSavings', 'Current Savings', { allowNegative: false });
      const yrs = parseDec(inputs, 'years', 'Time to Goal', { min: 0.25, max: 60 });
      const apy = parseDec(inputs, 'annualYield', 'Annual Yield', { min: 0, max: 50 });
      [goal, cur, yrs, apy].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const n = Math.max(1, Math.round(yrs.value!.mul(12).toNumber()));
      const r = apy.value!.div(100).div(12);
      const fvCurrent = cur.value!.mul(new Decimal(1).plus(r).pow(n));
      const remainingGap = goal.value!.minus(fvCurrent);

      let monthlyReq = new Decimal(0);
      if (remainingGap.gt(0)) {
        monthlyReq = r.eq(0)
          ? remainingGap.div(n)
          : remainingGap.mul(r).div(new Decimal(1).plus(r).pow(n).minus(1));
      }

      const totalDeposits = cur.value!.plus(monthlyReq.mul(n));
      const interestEarned = Decimal.max(0, goal.value!.minus(totalDeposits));

      return {
        valid: true,
        errors: [],
        warnings: remainingGap.lte(0) ? ['Existing savings already grow past your goal without additional monthly deposits.'] : [],
        primaryMetric: {
          label: 'Required Monthly Savings',
          value: formatMoney(monthlyReq, currency),
          rawValue: monthlyReq.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Across ${n} months (${yrs.value!} years) at ${apy.value!}% yield`,
        },
        metrics: [
          { label: 'Future Value of Current Savings', value: formatMoney(fvCurrent, currency), rawValue: fvCurrent.toDecimalPlaces(2).toNumber() },
          { label: 'Total Principal Contributed', value: formatMoney(totalDeposits, currency), rawValue: totalDeposits.toDecimalPlaces(2).toNumber() },
          { label: 'Interest Contribution', value: formatMoney(interestEarned, currency), rawValue: interestEarned.toDecimalPlaces(2).toNumber() },
          { label: 'Weekly Equivalent Deposit', value: formatMoney(monthlyReq.mul(12).div(52), currency), rawValue: monthlyReq.mul(12).div(52).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Future value of existing ${formatMoney(cur.value!, currency)} over ${n} months = ${formatMoney(fvCurrent, currency)}.`,
          `2. Remaining funding gap = ${formatMoney(Decimal.max(0, remainingGap), currency)}.`,
          `3. Monthly sinking-fund payment required = ${formatMoney(monthlyReq, currency)}/month.`,
          `4. Total cash contributed = ${formatMoney(totalDeposits, currency)}; interest covers ${formatMoney(interestEarned, currency)}.`,
        ],
        interpretation: `Saving ${formatMoney(monthlyReq, currency)} per month for ${yrs.value!} years at ${apy.value!}% APY reaches your ${formatMoney(goal.value!, currency)} goal.`,
      };
    },
  },

  // 9. Investment Scenario Calculator
  {
    id: 'investment-scenario',
    slug: 'investment-scenario',
    name: 'Investment Scenario Calculator',
    shortName: 'Investment Scenarios',
    category: 'Loans & Personal Finance',
    supportsCurrency: true,
    description:
      'Compare conservative, base-case, and optimistic annual return trajectories side-by-side on the same capital deployment and horizon, adjusted for inflation.',
    formulaLabel: 'Multi-Scenario Real & Nominal Portfolio Comparison',
    formulaText: 'Real Return = [(1 + Nominal) / (1 + Inflation)] − 1',
    fields: [
      { key: 'initialCapital', label: 'Initial Investment', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'monthlyDeposit', label: 'Monthly Investment', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'years', label: 'Horizon', type: 'number', unit: 'years', min: 1, max: 60, required: true },
      { key: 'conservativeRate', label: 'Conservative Annual Return', type: 'number', unit: '%', min: -20, max: 50, required: true },
      { key: 'baseRate', label: 'Base Case Annual Return', type: 'number', unit: '%', min: -20, max: 50, required: true },
      { key: 'optimisticRate', label: 'Optimistic Annual Return', type: 'number', unit: '%', min: -20, max: 60, required: true },
      { key: 'inflationRate', label: 'Expected Annual Inflation', type: 'number', unit: '%', min: 0, max: 30, required: true },
    ],
    exampleInputs: {
      initialCapital: 50000,
      monthlyDeposit: 1000,
      years: 15,
      conservativeRate: 4.5,
      baseRate: 7.5,
      optimisticRate: 10.5,
      inflationRate: 2.5,
    },
    faqs: [
      {
        q: 'Why include an inflation-adjusted real value?',
        a: 'Nominal balances overstate future purchasing power. Deflating by expected inflation shows what the portfolio buys in today’s money.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const init = parseDec(inputs, 'initialCapital', 'Initial Investment', { allowNegative: false });
      const dep = parseDec(inputs, 'monthlyDeposit', 'Monthly Investment', { allowNegative: false });
      const yrs = parseDec(inputs, 'years', 'Horizon', { min: 1, max: 60 });
      const cRate = parseDec(inputs, 'conservativeRate', 'Conservative Return', { min: -20, max: 50 });
      const bRate = parseDec(inputs, 'baseRate', 'Base Return', { min: -20, max: 50 });
      const oRate = parseDec(inputs, 'optimisticRate', 'Optimistic Return', { min: -20, max: 60 });
      const inf = parseDec(inputs, 'inflationRate', 'Inflation Rate', { min: 0, max: 30 });
      [init, dep, yrs, cRate, bRate, oRate, inf].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const n = Math.round(yrs.value!.mul(12).toNumber());
      const calcFV = (annualPct: Decimal) => {
        const r = annualPct.div(100).div(12);
        let v = init.value!;
        const series: number[] = [];
        for (let m = 1; m <= n; m++) {
          v = v.mul(new Decimal(1).plus(r)).plus(dep.value!);
          if (m % 12 === 0 || m === n) series.push(v.toDecimalPlaces(2).toNumber());
        }
        return { fv: v, series };
      };

      const cons = calcFV(cRate.value!);
      const base = calcFV(bRate.value!);
      const opt = calcFV(oRate.value!);
      const inflator = new Decimal(1).plus(inf.value!.div(100)).pow(yrs.value!);
      const baseReal = base.fv.div(inflator);
      const totalContributed = init.value!.plus(dep.value!.mul(n));

      const chartData = base.series.map((_, idx) => ({
        name: `Yr ${idx + 1}`,
        Conservative: cons.series[idx],
        Base: base.series[idx],
        Optimistic: opt.series[idx],
      }));

      return {
        valid: true,
        errors: [],
        warnings: cRate.value!.gt(bRate.value!) || bRate.value!.gt(oRate.value!)
          ? ['Expected return ordering is unusual (Conservative > Base or Base > Optimistic). Verify scenario assumptions.']
          : [],
        primaryMetric: {
          label: 'Base Case Portfolio Value',
          value: formatMoney(base.fv, currency),
          rawValue: base.fv.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Real purchasing power (today's ${currency}): ${formatMoney(baseReal, currency)}`,
        },
        metrics: [
          { label: `Conservative (${cRate.value!}%)`, value: formatMoney(cons.fv, currency), rawValue: cons.fv.toDecimalPlaces(2).toNumber() },
          { label: `Optimistic (${oRate.value!}%)`, value: formatMoney(opt.fv, currency), rawValue: opt.fv.toDecimalPlaces(2).toNumber() },
          { label: 'Total Contributed', value: formatMoney(totalContributed, currency), rawValue: totalContributed.toDecimalPlaces(2).toNumber() },
          { label: 'Outcome Spread (Opt − Cons)', value: formatMoney(opt.fv.minus(cons.fv), currency), rawValue: opt.fv.minus(cons.fv).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Total capital deployed over ${yrs.value!} years = ${formatMoney(totalContributed, currency)}.`,
          `2. Conservative (${cRate.value!}%): ${formatMoney(cons.fv, currency)} | Base (${bRate.value!}%): ${formatMoney(base.fv, currency)} | Optimistic (${oRate.value!}%): ${formatMoney(opt.fv, currency)}.`,
          `3. Cumulative inflation deflator at ${inf.value!}%/yr over ${yrs.value!} yrs = ${formatNumber(inflator, 4)}x.`,
          `4. Inflation-adjusted Base Case value = ${formatMoney(baseReal, currency)}.`,
        ],
        interpretation: `Across the ${yrs.value!}-year horizon, portfolio outcomes span from ${formatMoney(cons.fv, currency)} (conservative) to ${formatMoney(opt.fv, currency)} (optimistic), with a base real purchasing power of ${formatMoney(baseReal, currency)}.`,
        chartData,
        chartKeys: [
          { key: 'Conservative', label: 'Conservative', color: '#64748B' },
          { key: 'Base', label: 'Base Case', color: '#1E3A8A' },
          { key: 'Optimistic', label: 'Optimistic', color: '#15803D' },
        ],
      };
    },
  },

  // 10. ROI Calculator
  {
    id: 'roi',
    slug: 'roi',
    name: 'ROI Calculator',
    shortName: 'ROI',
    category: 'Business & Financial Performance',
    supportsCurrency: true,
    description:
      'Measure total Return on Investment (ROI), net gain or loss, and annualized Compound Annual Growth Rate (CAGR) over any holding period.',
    formulaLabel: 'Return on Investment & Annualized ROI',
    formulaText: 'ROI = [(Final Value − Initial Cost) / Initial Cost] × 100  |  Annualized ROI = [(Final / Initial)^(1/Years) − 1] × 100',
    fields: [
      { key: 'initialInvestment', label: 'Initial Investment Cost', type: 'number', unit: 'currency', min: 0.01, required: true },
      { key: 'finalValue', label: 'Final / Returned Value', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'years', label: 'Holding Period', type: 'number', unit: 'years', min: 0.08, max: 100, required: true },
    ],
    exampleInputs: { initialInvestment: 40000, finalValue: 58500, years: 3 },
    faqs: [
      {
        q: 'Why check Annualized ROI alongside total ROI?',
        a: 'A 40% total ROI over 1 year outperforms a 40% total ROI over 8 years. Annualized ROI (CAGR) standardizes returns for time comparison.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const init = parseDec(inputs, 'initialInvestment', 'Initial Investment', { min: 0.01 });
      const fin = parseDec(inputs, 'finalValue', 'Final Value', { allowNegative: false });
      const yrs = parseDec(inputs, 'years', 'Holding Period', { min: 0.08, max: 100 });
      [init, fin, yrs].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const netProfit = fin.value!.minus(init.value!);
      const roiPct = netProfit.div(init.value!).mul(100);
      const multiple = fin.value!.div(init.value!);
      const annualized = fin.value!.gt(0)
        ? multiple.pow(new Decimal(1).div(yrs.value!)).minus(1).mul(100)
        : new Decimal(-100);

      return {
        valid: true,
        errors: [],
        warnings: netProfit.lt(0) ? ['This investment resulted in a net capital loss.'] : [],
        primaryMetric: {
          label: 'Total Return on Investment (ROI)',
          value: `${formatNumber(roiPct, 2)}%`,
          rawValue: roiPct.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Annualized ROI (CAGR): ${formatNumber(annualized, 2)}% per year`,
        },
        metrics: [
          { label: 'Net Gain / Loss', value: formatMoney(netProfit, currency), rawValue: netProfit.toDecimalPlaces(2).toNumber() },
          { label: 'Annualized ROI (CAGR)', value: `${formatNumber(annualized, 2)}%`, rawValue: annualized.toDecimalPlaces(2).toNumber() },
          { label: 'Capital Multiple (MOIC)', value: `${formatNumber(multiple, 2)}x`, rawValue: multiple.toDecimalPlaces(2).toNumber() },
          { label: 'Holding Duration', value: `${yrs.value!} yrs`, rawValue: yrs.value!.toNumber() },
        ],
        steps: [
          `1. Net profit = ${formatMoney(fin.value!, currency)} − ${formatMoney(init.value!, currency)} = ${formatMoney(netProfit, currency)}.`,
          `2. Total ROI = (${formatMoney(netProfit, currency)} ÷ ${formatMoney(init.value!, currency)}) × 100 = ${formatNumber(roiPct, 2)}%.`,
          `3. Annualized CAGR = ((${formatNumber(multiple, 4)})^(1/${yrs.value!}) − 1) × 100 = ${formatNumber(annualized, 2)}%.`,
        ],
        interpretation: `Deploying ${formatMoney(init.value!, currency)} generated ${formatMoney(netProfit, currency)} (${formatNumber(roiPct, 2)}% total ROI, or ${formatNumber(annualized, 2)}% annualized over ${yrs.value!} years).`,
      };
    },
  },

  // 11. Inflation Calculator
  {
    id: 'inflation',
    slug: 'inflation',
    name: 'Inflation Calculator',
    shortName: 'Inflation',
    category: 'Business & Financial Performance',
    supportsCurrency: true,
    description:
      'Evaluate cumulative purchasing power erosion and the future nominal cost required to match today’s real value across any multi-year inflation rate.',
    formulaLabel: 'Future Cost & Real Purchasing Power',
    formulaText: 'Future Cost = Present × (1 + i)^t  |  Real Purchasing Power = Present / (1 + i)^t',
    fields: [
      { key: 'presentAmount', label: 'Current Amount', type: 'number', unit: 'currency', min: 0.01, required: true },
      { key: 'inflationRate', label: 'Annual Inflation Rate', type: 'number', unit: '%', min: -10, max: 100, required: true },
      { key: 'years', label: 'Number of Years', type: 'number', unit: 'years', min: 1, max: 100, required: true },
    ],
    exampleInputs: { presentAmount: 100000, inflationRate: 3.2, years: 10 },
    faqs: [
      {
        q: 'What is the difference between Future Equivalent Cost and Real Purchasing Power?',
        a: 'Future Equivalent Cost is how much money you will need in the future to buy what your cash buys today. Real Purchasing Power is what that same nominal cash amount will actually be worth in today’s goods.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const amt = parseDec(inputs, 'presentAmount', 'Current Amount', { min: 0.01 });
      const inf = parseDec(inputs, 'inflationRate', 'Annual Inflation Rate', { min: -10, max: 100 });
      const yrs = parseDec(inputs, 'years', 'Number of Years', { min: 1, max: 100 });
      [amt, inf, yrs].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const factor = new Decimal(1).plus(inf.value!.div(100)).pow(yrs.value!);
      const futureCost = amt.value!.mul(factor);
      const realValue = amt.value!.div(factor);
      const cumInflationPct = factor.minus(1).mul(100);
      const powerLostPct = new Decimal(1).minus(new Decimal(1).div(factor)).mul(100);

      const chartData: Record<string, string | number>[] = [];
      const step = yrs.value!.gt(25) ? 5 : 1;
      for (let y = 0; y <= yrs.value!.toNumber(); y += step) {
        const f = new Decimal(1).plus(inf.value!.div(100)).pow(y);
        chartData.push({
          name: `Yr ${y}`,
          'Purchasing Power': amt.value!.div(f).toDecimalPlaces(2).toNumber(),
          'Equivalent Cost': amt.value!.mul(f).toDecimalPlaces(2).toNumber(),
        });
      }

      return {
        valid: true,
        errors: [],
        warnings: inf.value!.gt(10) ? ['High inflation (>10%/yr) rapidly erodes nominal cash holdings.'] : [],
        primaryMetric: {
          label: `Equivalent Future Cost (${yrs.value!} yrs)`,
          value: formatMoney(futureCost, currency),
          rawValue: futureCost.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Real value of uninvested ${formatMoney(amt.value!, currency)}: ${formatMoney(realValue, currency)}`,
        },
        metrics: [
          { label: 'Real Purchasing Power Retained', value: formatMoney(realValue, currency), rawValue: realValue.toDecimalPlaces(2).toNumber() },
          { label: 'Cumulative Price Increase', value: `${formatNumber(cumInflationPct, 2)}%`, rawValue: cumInflationPct.toDecimalPlaces(2).toNumber() },
          { label: 'Purchasing Power Erosion', value: `${formatNumber(powerLostPct, 2)}%`, rawValue: powerLostPct.toDecimalPlaces(2).toNumber() },
          { label: 'Nominal Increase Needed', value: formatMoney(futureCost.minus(amt.value!), currency), rawValue: futureCost.minus(amt.value!).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Compounding inflation factor = (1 + ${inf.value!}%)^${yrs.value!} = ${formatNumber(factor, 4)}.`,
          `2. Equivalent future cost = ${formatMoney(amt.value!, currency)} × ${formatNumber(factor, 4)} = ${formatMoney(futureCost, currency)}.`,
          `3. Future purchasing power of ${formatMoney(amt.value!, currency)} = ${formatMoney(amt.value!, currency)} ÷ ${formatNumber(factor, 4)} = ${formatMoney(realValue, currency)}.`,
        ],
        interpretation: `At ${inf.value!}% annual inflation over ${yrs.value!} years, prices rise by ${formatNumber(cumInflationPct, 2)}%, reducing the real buying power of ${formatMoney(amt.value!, currency)} to ${formatMoney(realValue, currency)}.`,
        chartData,
        chartKeys: [
          { key: 'Equivalent Cost', label: 'Equivalent Future Cost', color: '#B45309' },
          { key: 'Purchasing Power', label: 'Real Purchasing Power', color: '#1E3A8A' },
        ],
      };
    },
  },

  // 12. Profit Margin Calculator
  {
    id: 'profit-margin',
    slug: 'profit-margin',
    name: 'Profit Margin Calculator',
    shortName: 'Profit Margin',
    category: 'Business & Financial Performance',
    supportsCurrency: true,
    description:
      'Compute gross profit, gross margin %, operating margin %, net margin %, and cost markup % from revenue, COGS, operating expenses, and taxes.',
    formulaLabel: 'Gross, Operating & Net Margin',
    formulaText: 'Gross Margin = (Revenue − COGS) / Revenue  |  Markup = (Revenue − COGS) / COGS  |  Net Margin = Net Profit / Revenue',
    fields: [
      { key: 'revenue', label: 'Total Revenue / Selling Price', type: 'number', unit: 'currency', min: 0.01, required: true },
      { key: 'cogs', label: 'Cost of Goods Sold (COGS)', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'operatingExpenses', label: 'Operating Expenses (OpEx)', type: 'number', unit: 'currency', min: 0, required: false },
      { key: 'taxAndInterest', label: 'Interest & Taxes', type: 'number', unit: 'currency', min: 0, required: false },
    ],
    exampleInputs: { revenue: 120000, cogs: 48000, operatingExpenses: 36000, taxAndInterest: 7500 },
    faqs: [
      {
        q: 'How is profit margin different from markup?',
        a: 'Margin divides profit by selling price (Revenue), whereas markup divides profit by cost (COGS). A 50% markup on a $100 cost equals a $150 selling price and a 33.33% gross margin.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const rev = parseDec(inputs, 'revenue', 'Revenue', { min: 0.01 });
      const cogs = parseDec(inputs, 'cogs', 'Cost of Goods Sold', { allowNegative: false });
      const opex = parseDec(inputs, 'operatingExpenses', 'Operating Expenses', { required: false, allowNegative: false });
      const tax = parseDec(inputs, 'taxAndInterest', 'Interest & Taxes', { required: false, allowNegative: false });
      [rev, cogs, opex, tax].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const grossProfit = rev.value!.minus(cogs.value!);
      const grossMargin = grossProfit.div(rev.value!).mul(100);
      const markup = cogs.value!.gt(0) ? grossProfit.div(cogs.value!).mul(100) : null;
      const operatingProfit = grossProfit.minus(opex.value!);
      const operatingMargin = operatingProfit.div(rev.value!).mul(100);
      const netProfit = operatingProfit.minus(tax.value!);
      const netMargin = netProfit.div(rev.value!).mul(100);

      if (grossProfit.lt(0)) warnings.push('COGS exceeds revenue — unit economics are negative before operating overhead.');
      else if (netProfit.lt(0)) warnings.push('Operating expenses and tax/interest push net income into a loss.');

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Net Profit Margin',
          value: `${formatNumber(netMargin, 2)}%`,
          rawValue: netMargin.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Net Profit: ${formatMoney(netProfit, currency)} | Gross Margin: ${formatNumber(grossMargin, 2)}%`,
        },
        metrics: [
          { label: 'Gross Profit', value: formatMoney(grossProfit, currency), rawValue: grossProfit.toDecimalPlaces(2).toNumber() },
          { label: 'Gross Margin', value: `${formatNumber(grossMargin, 2)}%`, rawValue: grossMargin.toDecimalPlaces(2).toNumber() },
          { label: 'Operating Margin (EBIT)', value: `${formatNumber(operatingMargin, 2)}%`, rawValue: operatingMargin.toDecimalPlaces(2).toNumber() },
          { label: 'Markup on COGS', value: markup !== null ? `${formatNumber(markup, 2)}%` : 'N/A (Zero COGS)', rawValue: markup ? markup.toDecimalPlaces(2).toNumber() : null },
        ],
        steps: [
          `1. Gross Profit = ${formatMoney(rev.value!, currency)} − ${formatMoney(cogs.value!, currency)} = ${formatMoney(grossProfit, currency)} (${formatNumber(grossMargin, 2)}% margin).`,
          `2. Operating Profit (EBIT) = ${formatMoney(grossProfit, currency)} − ${formatMoney(opex.value!, currency)} = ${formatMoney(operatingProfit, currency)} (${formatNumber(operatingMargin, 2)}% margin).`,
          `3. Net Profit = ${formatMoney(operatingProfit, currency)} − ${formatMoney(tax.value!, currency)} = ${formatMoney(netProfit, currency)} (${formatNumber(netMargin, 2)}% net margin).`,
        ],
        interpretation: `Out of ${formatMoney(rev.value!, currency)} in revenue, ${formatMoney(grossProfit, currency)} remains after direct costs (${formatNumber(grossMargin, 2)}%) and ${formatMoney(netProfit, currency)} flows to net profit (${formatNumber(netMargin, 2)}%).`,
      };
    },
  },

  // 13. Tax, VAT and Discount Calculator
  {
    id: 'tax-vat-discount',
    slug: 'tax-vat-discount',
    name: 'Tax, VAT and Discount Calculator',
    shortName: 'Tax, VAT & Discount',
    category: 'Business & Financial Performance',
    supportsCurrency: true,
    description:
      'Compute net price, trade discount, VAT/GST/sales tax (supporting both tax-exclusive addition and tax-inclusive reverse extraction), and final invoice total.',
    formulaLabel: 'Discount & VAT/Tax Calculation',
    formulaText: 'Exclusive: Total = (Base − Discount) × (1 + Tax%)  |  Inclusive: Net = Gross / (1 + Tax%)',
    fields: [
      { key: 'amount', label: 'Base / Invoice Amount', type: 'number', unit: 'currency', min: 0.01, required: true },
      { key: 'discountPct', label: 'Trade Discount', type: 'number', unit: '%', min: 0, max: 100, required: false },
      { key: 'taxRatePct', label: 'Tax / VAT / GST Rate', type: 'number', unit: '%', min: 0, max: 100, required: true },
      {
        key: 'mode',
        label: 'Tax Pricing Mode',
        type: 'select',
        required: true,
        options: [
          { value: 'exclusive', label: 'Add Tax (Price is Net / Ex-VAT)' },
          { value: 'inclusive', label: 'Extract Tax (Price is Gross / Inc-VAT)' },
        ],
      },
    ],
    exampleInputs: { amount: 4500, discountPct: 10, taxRatePct: 20, mode: 'exclusive' },
    faqs: [
      {
        q: 'Is VAT calculated before or after a trade discount?',
        a: 'Under standard IFRS / VAT invoice rules, unconditional trade discounts reduce the taxable base before applying VAT or sales tax.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const amt = parseDec(inputs, 'amount', 'Base Amount', { min: 0.01 });
      const disc = parseDec(inputs, 'discountPct', 'Trade Discount', { required: false, min: 0, max: 100 });
      const tax = parseDec(inputs, 'taxRatePct', 'Tax / VAT Rate', { min: 0, max: 100 });
      [amt, disc, tax].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const mode = String(inputs.mode || 'exclusive');
      const discountAmt = amt.value!.mul(disc.value!.div(100));
      const discountedBase = amt.value!.minus(discountAmt);
      const taxFactor = tax.value!.div(100);

      let netAmount: Decimal;
      let taxAmount: Decimal;
      let grossTotal: Decimal;

      if (mode === 'inclusive') {
        grossTotal = discountedBase;
        netAmount = grossTotal.div(new Decimal(1).plus(taxFactor));
        taxAmount = grossTotal.minus(netAmount);
      } else {
        netAmount = discountedBase;
        taxAmount = netAmount.mul(taxFactor);
        grossTotal = netAmount.plus(taxAmount);
      }

      return {
        valid: true,
        errors: [],
        warnings: [],
        primaryMetric: {
          label: mode === 'inclusive' ? 'Extracted Net Amount (Ex-Tax)' : 'Final Gross Invoice Total',
          value: formatMoney(mode === 'inclusive' ? netAmount : grossTotal, currency),
          rawValue: (mode === 'inclusive' ? netAmount : grossTotal).toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `VAT / Tax (${tax.value!}%): ${formatMoney(taxAmount, currency)}`,
        },
        metrics: [
          { label: 'Discount Deducted', value: formatMoney(discountAmt, currency), rawValue: discountAmt.toDecimalPlaces(2).toNumber() },
          { label: 'Net Taxable Value', value: formatMoney(netAmount, currency), rawValue: netAmount.toDecimalPlaces(2).toNumber() },
          { label: `Tax / VAT (${tax.value!}%)`, value: formatMoney(taxAmount, currency), rawValue: taxAmount.toDecimalPlaces(2).toNumber() },
          { label: 'Gross Payable Total', value: formatMoney(grossTotal, currency), rawValue: grossTotal.toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Discount (${disc.value!}%): ${formatMoney(amt.value!, currency)} − ${formatMoney(discountAmt, currency)} = ${formatMoney(discountedBase, currency)}.`,
          mode === 'inclusive'
            ? `2. Reverse-extract ${tax.value!}% VAT: ${formatMoney(grossTotal, currency)} ÷ (1 + ${tax.value!}%) = ${formatMoney(netAmount, currency)} net.`
            : `2. Apply ${tax.value!}% VAT on net base: ${formatMoney(netAmount, currency)} × ${tax.value!}% = ${formatMoney(taxAmount, currency)}.`,
          `3. Invoice summary: Net ${formatMoney(netAmount, currency)} + Tax ${formatMoney(taxAmount, currency)} = Gross ${formatMoney(grossTotal, currency)}.`,
        ],
        interpretation: `After a ${disc.value!}% discount, the net taxable amount is ${formatMoney(netAmount, currency)} with ${formatMoney(taxAmount, currency)} in tax (${tax.value!}%) for a gross invoice total of ${formatMoney(grossTotal, currency)}.`,
      };
    },
  },

  // 14. Payment Processing Fee Calculator
  {
    id: 'payment-processing-fee',
    slug: 'payment-processing-fee',
    name: 'Payment Processing Fee Calculator',
    shortName: 'Payment Fees',
    category: 'Business & Financial Performance',
    supportsCurrency: true,
    description:
      'Calculate merchant gateway fees (Stripe, PayPal, Adyen, cards), effective percentage rate, net settlement, and gross charge needed to pass fees transparently.',
    formulaLabel: 'Merchant Fee & Reverse Gross Charge',
    formulaText: 'Fee = (Amount × Rate%) + Fixed Fee  |  Reverse Gross = (Target Net + Fixed Fee) / (1 − Rate%)',
    fields: [
      { key: 'transactionAmount', label: 'Transaction Amount', type: 'number', unit: 'currency', min: 0.5, required: true },
      { key: 'percentageFee', label: 'Processor Percentage Fee', type: 'number', unit: '%', min: 0, max: 25, required: true },
      { key: 'fixedFee', label: 'Fixed Per-Transaction Fee', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'intlCrossBorderPct', label: 'Optional International / FX Surcharge', type: 'number', unit: '%', min: 0, max: 15, required: false },
    ],
    exampleInputs: { transactionAmount: 1000, percentageFee: 2.9, fixedFee: 0.3, intlCrossBorderPct: 1.5 },
    faqs: [
      {
        q: 'Why does the reverse charge formula divide by (1 − rate) instead of simply adding the percentage?',
        a: 'Because the payment processor charges its percentage on the entire gross transaction, including any surcharge added on top.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const amt = parseDec(inputs, 'transactionAmount', 'Transaction Amount', { min: 0.5 });
      const pct = parseDec(inputs, 'percentageFee', 'Percentage Fee', { min: 0, max: 25 });
      const fixed = parseDec(inputs, 'fixedFee', 'Fixed Fee', { allowNegative: false });
      const intl = parseDec(inputs, 'intlCrossBorderPct', 'International Surcharge', { required: false, min: 0, max: 15 });
      [amt, pct, fixed, intl].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const totalRate = pct.value!.plus(intl.value!).div(100);
      const totalFee = amt.value!.mul(totalRate).plus(fixed.value!);
      const netSettled = amt.value!.minus(totalFee);
      const effectivePct = totalFee.div(amt.value!).mul(100);
      const grossToNetOriginal = amt.value!.plus(fixed.value!).div(new Decimal(1).minus(totalRate));

      return {
        valid: true,
        errors: [],
        warnings: netSettled.lte(0) ? ['Processing fees exceed transaction value.'] : [],
        primaryMetric: {
          label: 'Net Merchant Settlement',
          value: formatMoney(netSettled, currency),
          rawValue: netSettled.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Total fee: ${formatMoney(totalFee, currency)} (${formatNumber(effectivePct, 2)}% effective)`,
        },
        metrics: [
          { label: 'Total Processing Fee', value: formatMoney(totalFee, currency), rawValue: totalFee.toDecimalPlaces(2).toNumber() },
          { label: 'Effective Fee Rate', value: `${formatNumber(effectivePct, 2)}%`, rawValue: effectivePct.toDecimalPlaces(2).toNumber() },
          { label: 'Gross Charge to Net Full Amount', value: formatMoney(grossToNetOriginal, currency), rawValue: grossToNetOriginal.toDecimalPlaces(2).toNumber() },
          { label: 'Fee Difference on Reverse Charge', value: formatMoney(grossToNetOriginal.minus(amt.value!), currency), rawValue: grossToNetOriginal.minus(amt.value!).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Combined percentage rate = ${pct.value!}% + ${intl.value!}% = ${formatNumber(totalRate.mul(100), 2)}%.`,
          `2. Fee = (${formatMoney(amt.value!, currency)} × ${formatNumber(totalRate.mul(100), 2)}%) + ${formatMoney(fixed.value!, currency)} = ${formatMoney(totalFee, currency)}.`,
          `3. Net settlement = ${formatMoney(amt.value!, currency)} − ${formatMoney(totalFee, currency)} = ${formatMoney(netSettled, currency)}.`,
          `4. To net ${formatMoney(amt.value!, currency)}, charge (${formatMoney(amt.value!, currency)} + ${formatMoney(fixed.value!, currency)}) ÷ (1 − ${formatNumber(totalRate.mul(100), 2)}%) = ${formatMoney(grossToNetOriginal, currency)}.`,
        ],
        interpretation: `Merchant processing consumes ${formatMoney(totalFee, currency)} (${formatNumber(effectivePct, 2)}%), settling ${formatMoney(netSettled, currency)} into your account.`,
      };
    },
  },

  // 15. Break-Even Calculator
  {
    id: 'break-even',
    slug: 'break-even',
    name: 'Break-Even Calculator',
    shortName: 'Break-Even',
    category: 'Business & Financial Performance',
    supportsCurrency: true,
    description:
      'Calculate break-even unit volume, break-even revenue, contribution margin ratio, and units needed to hit a target operating profit.',
    formulaLabel: 'Break-Even Units & Revenue',
    formulaText: 'Break-Even Units = Fixed Costs / (Selling Price − Variable Cost)  |  Break-Even Revenue = Fixed Costs / Contribution Margin Ratio',
    fields: [
      { key: 'fixedCosts', label: 'Total Fixed Costs (Period)', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'unitPrice', label: 'Selling Price per Unit', type: 'number', unit: 'currency', min: 0.01, required: true },
      { key: 'variableCost', label: 'Variable Cost per Unit', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'targetProfit', label: 'Optional Target Operating Profit', type: 'number', unit: 'currency', min: 0, required: false },
    ],
    exampleInputs: { fixedCosts: 45000, unitPrice: 120, variableCost: 45, targetProfit: 25000 },
    faqs: [
      {
        q: 'What if variable cost equals or exceeds unit price?',
        a: 'Contribution margin is zero or negative, meaning each unit sold loses money and the business can never break even without raising price or lowering variable cost.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const fixed = parseDec(inputs, 'fixedCosts', 'Fixed Costs', { allowNegative: false });
      const price = parseDec(inputs, 'unitPrice', 'Selling Price per Unit', { min: 0.01 });
      const vCost = parseDec(inputs, 'variableCost', 'Variable Cost per Unit', { allowNegative: false });
      const target = parseDec(inputs, 'targetProfit', 'Target Profit', { required: false, allowNegative: false });
      [fixed, price, vCost, target].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const cmUnit = price.value!.minus(vCost.value!);
      if (cmUnit.lte(0)) {
        return fail(['Selling price per unit must strictly exceed variable cost per unit to generate positive contribution margin.']);
      }

      const cmRatio = cmUnit.div(price.value!);
      const beUnits = fixed.value!.div(cmUnit).ceil();
      const beRevenue = fixed.value!.div(cmRatio);
      const targetUnits = fixed.value!.plus(target.value!).div(cmUnit).ceil();
      const targetRevenue = fixed.value!.plus(target.value!).div(cmRatio);

      const maxUnits = Math.max(beUnits.mul(2).toNumber(), targetUnits.mul(1.25).ceil().toNumber(), 10);
      const steps = 6;
      const chartData: Record<string, string | number>[] = [];
      for (let i = 0; i <= steps; i++) {
        const u = Math.round((maxUnits / steps) * i);
        chartData.push({
          name: `${u} u`,
          Revenue: price.value!.mul(u).toDecimalPlaces(2).toNumber(),
          'Total Cost': fixed.value!.plus(vCost.value!.mul(u)).toDecimalPlaces(2).toNumber(),
        });
      }

      return {
        valid: true,
        errors: [],
        warnings: cmRatio.lt(0.2) ? ['Contribution margin ratio is below 20% — high sales volume is required to absorb fixed overhead.'] : [],
        primaryMetric: {
          label: 'Break-Even Sales Volume',
          value: `${formatNumber(beUnits, 0)} units`,
          rawValue: beUnits.toNumber(),
          highlight: true,
          sublabel: `Break-even revenue: ${formatMoney(beRevenue, currency)}`,
        },
        metrics: [
          { label: 'Unit Contribution Margin', value: formatMoney(cmUnit, currency), rawValue: cmUnit.toDecimalPlaces(2).toNumber() },
          { label: 'Contribution Margin Ratio', value: `${formatNumber(cmRatio.mul(100), 2)}%`, rawValue: cmRatio.mul(100).toDecimalPlaces(2).toNumber() },
          { label: 'Units for Target Profit', value: `${formatNumber(targetUnits, 0)} units`, rawValue: targetUnits.toNumber() },
          { label: 'Revenue for Target Profit', value: formatMoney(targetRevenue, currency), rawValue: targetRevenue.toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Contribution margin per unit = ${formatMoney(price.value!, currency)} − ${formatMoney(vCost.value!, currency)} = ${formatMoney(cmUnit, currency)} (${formatNumber(cmRatio.mul(100), 2)}%).`,
          `2. Break-even units = ceil(${formatMoney(fixed.value!, currency)} ÷ ${formatMoney(cmUnit, currency)}) = ${beUnits.toFixed(0)} units.`,
          `3. Break-even revenue = ${formatMoney(fixed.value!, currency)} ÷ ${formatNumber(cmRatio, 4)} = ${formatMoney(beRevenue, currency)}.`,
          `4. To earn ${formatMoney(target.value!, currency)} profit: ${targetUnits.toFixed(0)} units (${formatMoney(targetRevenue, currency)} revenue).`,
        ],
        interpretation: `Each unit contributes ${formatMoney(cmUnit, currency)} toward fixed overhead. You break even at ${beUnits.toFixed(0)} units (${formatMoney(beRevenue, currency)}) and reach target profit at ${targetUnits.toFixed(0)} units.`,
        chartData,
        chartKeys: [
          { key: 'Revenue', label: 'Total Revenue', color: '#15803D' },
          { key: 'Total Cost', label: 'Total Cost', color: '#B91C1C' },
        ],
      };
    },
  },

  // 16. Percentage Growth Calculator
  {
    id: 'percentage-growth',
    slug: 'percentage-growth',
    name: 'Percentage Growth Calculator',
    shortName: 'Percentage Growth',
    category: 'Business & Financial Performance',
    supportsCurrency: false,
    description:
      'Measure period-over-period percentage change, absolute variance, growth multiple, and Compound Periodic Growth Rate (CAGR / CMGR) across multiple periods.',
    formulaLabel: 'Growth Rate & Compound Periodic Rate',
    formulaText: 'Total Change % = [(End − Start) / |Start|] × 100  |  CAGR = [(End / Start)^(1 / Periods) − 1] × 100',
    fields: [
      { key: 'startValue', label: 'Starting Value', type: 'number', required: true },
      { key: 'endValue', label: 'Ending Value', type: 'number', required: true },
      { key: 'periods', label: 'Number of Periods (Years / Months)', type: 'number', min: 1, max: 240, required: true },
    ],
    exampleInputs: { startValue: 180000, endValue: 265000, periods: 3 },
    faqs: [
      {
        q: 'Can CAGR be calculated if the starting value is negative or zero?',
        a: 'No — CAGR requires strictly positive starting and ending values. In those cases, CalcuAudit reports absolute delta and percentage change relative to |Start| while noting CAGR is undefined.',
      },
    ],
    compute: (inputs) => {
      const errors: string[] = [];
      const start = parseDec(inputs, 'startValue', 'Starting Value', { allowNegative: true });
      const end = parseDec(inputs, 'endValue', 'Ending Value', { allowNegative: true });
      const periods = parseDec(inputs, 'periods', 'Number of Periods', { min: 1, max: 240 });
      [start, end, periods].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);
      if (start.value!.eq(0)) return fail(['Starting Value cannot be zero when computing percentage growth.']);

      const delta = end.value!.minus(start.value!);
      const pctChange = delta.div(start.value!.abs()).mul(100);
      const canCagr = start.value!.gt(0) && end.value!.gt(0);
      const cagr = canCagr ? end.value!.div(start.value!).pow(new Decimal(1).div(periods.value!)).minus(1).mul(100) : null;
      const multiple = start.value!.gt(0) ? end.value!.div(start.value!) : null;

      return {
        valid: true,
        errors: [],
        warnings: !canCagr ? ['Compound periodic growth rate (CAGR) is undefined when starting or ending values are non-positive.'] : [],
        primaryMetric: {
          label: 'Total Percentage Change',
          value: `${pctChange.gte(0) ? '+' : ''}${formatNumber(pctChange, 2)}%`,
          rawValue: pctChange.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: cagr !== null ? `Compound rate per period: ${cagr.gte(0) ? '+' : ''}${formatNumber(cagr, 2)}%` : 'CAGR undefined for non-positive endpoints',
        },
        metrics: [
          { label: 'Absolute Variance', value: `${delta.gte(0) ? '+' : ''}${formatNumber(delta, 2)}`, rawValue: delta.toDecimalPlaces(2).toNumber() },
          { label: 'Compound Periodic Rate', value: cagr !== null ? `${formatNumber(cagr, 2)}%` : 'N/A', rawValue: cagr ? cagr.toDecimalPlaces(2).toNumber() : null },
          { label: 'Ending / Starting Ratio', value: multiple !== null ? `${formatNumber(multiple, 2)}x` : 'N/A', rawValue: multiple ? multiple.toDecimalPlaces(2).toNumber() : null },
          { label: 'Average Linear Change / Period', value: formatNumber(delta.div(periods.value!), 2), rawValue: delta.div(periods.value!).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Absolute change = ${formatNumber(end.value!, 2)} − ${formatNumber(start.value!, 2)} = ${formatNumber(delta, 2)}.`,
          `2. Percentage change = (${formatNumber(delta, 2)} ÷ |${formatNumber(start.value!, 2)}|) × 100 = ${formatNumber(pctChange, 2)}%.`,
          cagr !== null
            ? `3. Compound rate over ${periods.value!} periods = ((${formatNumber(end.value!, 2)} / ${formatNumber(start.value!, 2)})^(1/${periods.value!}) − 1) × 100 = ${formatNumber(cagr, 2)}%.`
            : `3. Compound periodic growth rate skipped due to non-positive values.`,
        ],
        interpretation: `Value moved by ${delta.gte(0) ? '+' : ''}${formatNumber(delta, 2)} (${pctChange.gte(0) ? '+' : ''}${formatNumber(pctChange, 2)}%) across ${periods.value!} periods.`,
      };
    },
  },

  // 17. AdSense RPM Calculator
  {
    id: 'adsense-rpm',
    slug: 'adsense-rpm',
    name: 'AdSense RPM Calculator',
    shortName: 'AdSense RPM',
    category: 'Website & SaaS Business',
    supportsCurrency: true,
    description:
      'Estimate publisher ad revenue per thousand pageviews (Page RPM), monthly/annual display earnings, and click yield from traffic, CTR, and CPC.',
    formulaLabel: 'Page RPM & Estimated Ad Revenue',
    formulaText: 'Clicks = Pageviews × CTR%  |  Revenue = Clicks × CPC  |  Page RPM = (Revenue / Pageviews) × 1,000',
    fields: [
      { key: 'monthlyPageviews', label: 'Monthly Pageviews', type: 'number', unit: 'views', min: 1, required: true },
      { key: 'ctrPct', label: 'Ad Click-Through Rate (CTR)', type: 'number', unit: '%', min: 0, max: 100, required: true },
      { key: 'cpc', label: 'Average Cost Per Click (CPC)', type: 'number', unit: 'currency', min: 0, required: true },
    ],
    exampleInputs: { monthlyPageviews: 150000, ctrPct: 1.8, cpc: 0.45 },
    faqs: [
      {
        q: 'How does Page RPM relate to CTR and CPC?',
        a: 'Page RPM = CTR% × CPC × 10. Improving either ad viewability/CTR or content commercial intent (CPC) raises RPM linearly.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const pv = parseDec(inputs, 'monthlyPageviews', 'Monthly Pageviews', { min: 1 });
      const ctr = parseDec(inputs, 'ctrPct', 'CTR', { min: 0, max: 100 });
      const cpc = parseDec(inputs, 'cpc', 'CPC', { allowNegative: false });
      [pv, ctr, cpc].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const clicks = pv.value!.mul(ctr.value!.div(100));
      const monthlyRev = clicks.mul(cpc.value!);
      const rpm = monthlyRev.div(pv.value!).mul(1000);
      const dailyRev = monthlyRev.div(30);
      const annualRev = monthlyRev.mul(12);

      return {
        valid: true,
        errors: [],
        warnings: ctr.value!.gt(8) ? ['CTR above 8% is unusually high for standard display networks; check for invalid-click risk.'] : [],
        primaryMetric: {
          label: 'Estimated Page RPM',
          value: formatMoney(rpm, currency),
          rawValue: rpm.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Projected monthly revenue: ${formatMoney(monthlyRev, currency)}`,
        },
        metrics: [
          { label: 'Estimated Monthly Earnings', value: formatMoney(monthlyRev, currency), rawValue: monthlyRev.toDecimalPlaces(2).toNumber() },
          { label: 'Estimated Annual Earnings', value: formatMoney(annualRev, currency), rawValue: annualRev.toDecimalPlaces(2).toNumber() },
          { label: 'Daily Average Earnings', value: formatMoney(dailyRev, currency), rawValue: dailyRev.toDecimalPlaces(2).toNumber() },
          { label: 'Projected Monthly Clicks', value: formatNumber(clicks, 0), rawValue: clicks.toDecimalPlaces(0).toNumber() },
        ],
        steps: [
          `1. Monthly clicks = ${formatNumber(pv.value!, 0)} × ${ctr.value!}% = ${formatNumber(clicks, 0)} clicks.`,
          `2. Monthly ad revenue = ${formatNumber(clicks, 0)} × ${formatMoney(cpc.value!, currency)} = ${formatMoney(monthlyRev, currency)}.`,
          `3. Page RPM = (${formatMoney(monthlyRev, currency)} ÷ ${formatNumber(pv.value!, 0)}) × 1,000 = ${formatMoney(rpm, currency)}.`,
        ],
        interpretation: `At ${ctr.value!}% CTR and ${formatMoney(cpc.value!, currency)} CPC, every 1,000 pageviews yields ${formatMoney(rpm, currency)} (RPM), producing ${formatMoney(monthlyRev, currency)}/month.`,
      };
    },
  },

  // 18. Pageviews Needed Calculator
  {
    id: 'pageviews-needed',
    slug: 'pageviews-needed',
    name: 'Pageviews Needed Calculator',
    shortName: 'Pageviews Needed',
    category: 'Website & SaaS Business',
    supportsCurrency: true,
    description:
      'Reverse-engineer the monthly and daily website pageviews required to hit an ad revenue goal at a known Page RPM.',
    formulaLabel: 'Required Monthly Pageviews',
    formulaText: 'Monthly Pageviews = (Target Monthly Revenue / Page RPM) × 1,000',
    fields: [
      { key: 'targetMonthlyRevenue', label: 'Target Monthly Ad Revenue', type: 'number', unit: 'currency', min: 1, required: true },
      { key: 'pageRpm', label: 'Expected Page RPM', type: 'number', unit: 'currency', min: 0.01, required: true },
      { key: 'pagesPerSession', label: 'Average Pages per Visit', type: 'number', min: 1, max: 50, required: false },
    ],
    exampleInputs: { targetMonthlyRevenue: 5000, pageRpm: 18, pagesPerSession: 1.7 },
    faqs: [
      {
        q: 'Why does pages-per-session matter?',
        a: 'Increasing internal engagement from 1.2 to 2.0 pages per session cuts the unique visitors required to hit your revenue goal by 40%.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const rev = parseDec(inputs, 'targetMonthlyRevenue', 'Target Monthly Revenue', { min: 1 });
      const rpm = parseDec(inputs, 'pageRpm', 'Expected Page RPM', { min: 0.01 });
      const pps = parseDec(inputs, 'pagesPerSession', 'Pages per Visit', { required: false, min: 1, max: 50 });
      [rev, rpm, pps].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const effectivePps = pps.value!.gt(0) ? pps.value! : new Decimal(1);
      const monthlyPv = rev.value!.div(rpm.value!).mul(1000).ceil();
      const dailyPv = monthlyPv.div(30).ceil();
      const monthlySessions = monthlyPv.div(effectivePps).ceil();
      const dailySessions = monthlySessions.div(30).ceil();

      return {
        valid: true,
        errors: [],
        warnings: [],
        primaryMetric: {
          label: 'Monthly Pageviews Required',
          value: formatNumber(monthlyPv, 0),
          rawValue: monthlyPv.toNumber(),
          highlight: true,
          sublabel: `${formatNumber(dailyPv, 0)} pageviews/day at ${formatMoney(rpm.value!, currency)} RPM`,
        },
        metrics: [
          { label: 'Daily Pageviews Needed', value: formatNumber(dailyPv, 0), rawValue: dailyPv.toNumber() },
          { label: 'Monthly Visits / Sessions', value: formatNumber(monthlySessions, 0), rawValue: monthlySessions.toNumber() },
          { label: 'Daily Visits Needed', value: formatNumber(dailySessions, 0), rawValue: dailySessions.toNumber() },
          { label: 'Annualised Revenue Target', value: formatMoney(rev.value!.mul(12), currency), rawValue: rev.value!.mul(12).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Monthly pageviews = (${formatMoney(rev.value!, currency)} ÷ ${formatMoney(rpm.value!, currency)}) × 1,000 = ${formatNumber(monthlyPv, 0)}.`,
          `2. Daily pageviews = ${formatNumber(monthlyPv, 0)} ÷ 30 = ${formatNumber(dailyPv, 0)}/day.`,
          `3. Monthly sessions (at ${formatNumber(effectivePps, 2)} pages/visit) = ${formatNumber(monthlySessions, 0)}.`,
        ],
        interpretation: `Generating ${formatMoney(rev.value!, currency)}/month at ${formatMoney(rpm.value!, currency)} RPM requires ${formatNumber(monthlyPv, 0)} monthly pageviews (${formatNumber(dailySessions, 0)} daily sessions).`,
      };
    },
  },

  // 19. Sponsorship Rate Calculator
  {
    id: 'sponsorship-rate',
    slug: 'sponsorship-rate',
    name: 'Sponsorship Rate Calculator',
    shortName: 'Sponsorship Rate',
    category: 'Website & SaaS Business',
    supportsCurrency: true,
    description:
      'Price newsletter, podcast, video, or B2B website sponsorships using guaranteed impressions, niche CPM benchmark, engagement multiplier, and exclusivity/usage rights.',
    formulaLabel: 'Recommended Sponsorship Fee',
    formulaText: 'Fee = [(Impressions / 1,000) × Base CPM × Engagement Multiplier] × (1 + Exclusivity% + Usage Rights%)',
    fields: [
      { key: 'impressions', label: 'Guaranteed Impressions / Views / Opens', type: 'number', min: 100, required: true },
      { key: 'baseCpm', label: 'Niche Base CPM', type: 'number', unit: 'currency', min: 1, required: true },
      { key: 'engagementMultiplier', label: 'Audience Quality / Engagement Multiplier', type: 'number', min: 0.5, max: 3, step: 0.1, required: true },
      { key: 'exclusivityPct', label: 'Category Exclusivity Premium', type: 'number', unit: '%', min: 0, max: 100, required: false },
      { key: 'usageRightsPct', label: 'Paid Whitelisting / Usage Rights Fee', type: 'number', unit: '%', min: 0, max: 100, required: false },
    ],
    exampleInputs: { impressions: 45000, baseCpm: 35, engagementMultiplier: 1.2, exclusivityPct: 15, usageRightsPct: 10 },
    faqs: [
      {
        q: 'What is a typical B2B fintech/SaaS newsletter CPM?',
        a: 'Targeted B2B finance and SaaS audiences typically command $30–$75 CPM depending on verified decision-maker concentration and click-through performance.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const imp = parseDec(inputs, 'impressions', 'Impressions', { min: 100 });
      const cpm = parseDec(inputs, 'baseCpm', 'Base CPM', { min: 1 });
      const mult = parseDec(inputs, 'engagementMultiplier', 'Engagement Multiplier', { min: 0.5, max: 3 });
      const excl = parseDec(inputs, 'exclusivityPct', 'Exclusivity Premium', { required: false, min: 0, max: 100 });
      const rights = parseDec(inputs, 'usageRightsPct', 'Usage Rights Fee', { required: false, min: 0, max: 100 });
      [imp, cpm, mult, excl, rights].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const basePrice = imp.value!.div(1000).mul(cpm.value!).mul(mult.value!);
      const addonFactor = new Decimal(1).plus(excl.value!.plus(rights.value!).div(100));
      const finalRate = basePrice.mul(addonFactor);
      const effectiveCpm = finalRate.div(imp.value!).mul(1000);

      return {
        valid: true,
        errors: [],
        warnings: [],
        primaryMetric: {
          label: 'Recommended Sponsorship Rate',
          value: formatMoney(finalRate, currency),
          rawValue: finalRate.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Effective all-in CPM: ${formatMoney(effectiveCpm, currency)}`,
        },
        metrics: [
          { label: 'Base Placement Value', value: formatMoney(basePrice, currency), rawValue: basePrice.toDecimalPlaces(2).toNumber() },
          { label: 'Exclusivity + Usage Add-Ons', value: formatMoney(finalRate.minus(basePrice), currency), rawValue: finalRate.minus(basePrice).toDecimalPlaces(2).toNumber() },
          { label: '4-Placement Bundle (10% Off)', value: formatMoney(finalRate.mul(4).mul(0.9), currency), rawValue: finalRate.mul(4).mul(0.9).toDecimalPlaces(2).toNumber() },
          { label: 'Effective CPM', value: formatMoney(effectiveCpm, currency), rawValue: effectiveCpm.toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Base media fee = (${formatNumber(imp.value!, 0)} ÷ 1,000) × ${formatMoney(cpm.value!, currency)} × ${mult.value!} = ${formatMoney(basePrice, currency)}.`,
          `2. Commercial rights multiplier = 1 + (${excl.value!}% + ${rights.value!}%) = ${formatNumber(addonFactor, 2)}x.`,
          `3. Recommended quote = ${formatMoney(finalRate, currency)} (effective CPM ${formatMoney(effectiveCpm, currency)}).`,
        ],
        interpretation: `For ${formatNumber(imp.value!, 0)} guaranteed impressions with rights add-ons, price the sponsorship at ${formatMoney(finalRate, currency)} (${formatMoney(effectiveCpm, currency)} effective CPM).`,
      };
    },
  },

  // 20. SaaS LTV Calculator
  {
    id: 'saas-ltv',
    slug: 'saas-ltv',
    name: 'SaaS LTV Calculator',
    shortName: 'SaaS LTV',
    category: 'Website & SaaS Business',
    supportsCurrency: true,
    description:
      'Calculate gross-margin-adjusted Customer Lifetime Value (LTV), average customer lifespan, and LTV:CAC unit economics ratio for subscription businesses.',
    formulaLabel: 'Gross-Margin Adjusted SaaS LTV',
    formulaText: 'LTV = (ARPU × Gross Margin%) / Monthly Logo Churn Rate',
    fields: [
      { key: 'arpu', label: 'Average Monthly Revenue per Account (ARPU)', type: 'number', unit: 'currency', min: 0.01, required: true },
      { key: 'grossMarginPct', label: 'SaaS Gross Margin', type: 'number', unit: '%', min: 1, max: 100, required: true },
      { key: 'monthlyChurnPct', label: 'Monthly Churn Rate', type: 'number', unit: '%', min: 0.05, max: 100, required: true },
      { key: 'cac', label: 'Customer Acquisition Cost (CAC)', type: 'number', unit: 'currency', min: 0, required: false },
    ],
    exampleInputs: { arpu: 149, grossMarginPct: 82, monthlyChurnPct: 2.5, cac: 1200 },
    faqs: [
      {
        q: 'Why must SaaS LTV multiply ARPU by Gross Margin?',
        a: 'Using top-line ARPU ignores hosting, support, and payment costs. Gross-margin-adjusted LTV reflects true contribution available to recover CAC and fund growth.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const arpu = parseDec(inputs, 'arpu', 'Monthly ARPU', { min: 0.01 });
      const gm = parseDec(inputs, 'grossMarginPct', 'Gross Margin', { min: 1, max: 100 });
      const churn = parseDec(inputs, 'monthlyChurnPct', 'Monthly Churn Rate', { min: 0.05, max: 100 });
      const cac = parseDec(inputs, 'cac', 'CAC', { required: false, allowNegative: false });
      [arpu, gm, churn, cac].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const churnDec = churn.value!.div(100);
      const gmDec = gm.value!.div(100);
      const lifespanMonths = new Decimal(1).div(churnDec);
      const ltv = arpu.value!.mul(gmDec).div(churnDec);
      const revLtv = arpu.value!.div(churnDec);
      const ltvCac = cac.value!.gt(0) ? ltv.div(cac.value!) : null;

      if (ltvCac && ltvCac.lt(3)) {
        warnings.push('LTV:CAC ratio is below the standard 3.0x SaaS benchmark — evaluate pricing, retention, or acquisition efficiency.');
      }
      if (churn.value!.gt(5)) {
        warnings.push('Monthly churn above 5% implies losing nearly half the customer base each year.');
      }

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Gross-Margin Customer LTV',
          value: formatMoney(ltv, currency),
          rawValue: ltv.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: ltvCac ? `LTV:CAC Ratio: ${formatNumber(ltvCac, 2)}x` : `Implied average lifespan: ${formatNumber(lifespanMonths, 1)} months`,
        },
        metrics: [
          { label: 'Average Customer Lifespan', value: `${formatNumber(lifespanMonths, 1)} months`, rawValue: lifespanMonths.toDecimalPlaces(1).toNumber() },
          { label: 'Lifetime Gross Revenue', value: formatMoney(revLtv, currency), rawValue: revLtv.toDecimalPlaces(2).toNumber() },
          { label: 'Monthly Gross Profit / Account', value: formatMoney(arpu.value!.mul(gmDec), currency), rawValue: arpu.value!.mul(gmDec).toDecimalPlaces(2).toNumber() },
          { label: 'LTV : CAC Ratio', value: ltvCac ? `${formatNumber(ltvCac, 2)}x` : 'Enter CAC', rawValue: ltvCac ? ltvCac.toDecimalPlaces(2).toNumber() : null },
        ],
        steps: [
          `1. Monthly gross profit per account = ${formatMoney(arpu.value!, currency)} × ${gm.value!}% = ${formatMoney(arpu.value!.mul(gmDec), currency)}.`,
          `2. Expected lifespan = 1 ÷ ${churn.value!}% = ${formatNumber(lifespanMonths, 1)} months.`,
          `3. Gross-margin LTV = ${formatMoney(arpu.value!.mul(gmDec), currency)} × ${formatNumber(lifespanMonths, 1)} = ${formatMoney(ltv, currency)}.`,
          ltvCac ? `4. LTV:CAC = ${formatMoney(ltv, currency)} ÷ ${formatMoney(cac.value!, currency)} = ${formatNumber(ltvCac, 2)}x.` : `4. Provide CAC to evaluate payback and LTV:CAC ratio.`,
        ],
        interpretation: `Each acquired customer yields ${formatMoney(ltv, currency)} in lifetime gross profit over an average ${formatNumber(lifespanMonths, 1)}-month tenure${ltvCac ? `, producing a ${formatNumber(ltvCac, 2)}x LTV:CAC ratio` : ''}.`,
      };
    },
  },

  // 21. CAC Payback Calculator
  {
    id: 'cac-payback',
    slug: 'cac-payback',
    name: 'CAC Payback Calculator',
    shortName: 'CAC Payback',
    category: 'Website & SaaS Business',
    supportsCurrency: true,
    description:
      'Measure how many months of gross-margin-adjusted subscription revenue are required to recover Customer Acquisition Cost (CAC).',
    formulaLabel: 'CAC Payback Period (Months)',
    formulaText: 'CAC Payback (Months) = CAC / (Monthly ARPU × Gross Margin%)',
    fields: [
      { key: 'cac', label: 'Customer Acquisition Cost (CAC)', type: 'number', unit: 'currency', min: 1, required: true },
      { key: 'monthlyArpu', label: 'Monthly ARPU', type: 'number', unit: 'currency', min: 0.01, required: true },
      { key: 'grossMarginPct', label: 'Gross Margin', type: 'number', unit: '%', min: 1, max: 100, required: true },
      { key: 'salesMarketingSpend', label: 'Optional Monthly S&M Spend (for New Customers)', type: 'number', unit: 'currency', min: 0, required: false },
    ],
    exampleInputs: { cac: 1350, monthlyArpu: 165, grossMarginPct: 80, salesMarketingSpend: 27000 },
    faqs: [
      {
        q: 'What is a healthy SaaS CAC payback period?',
        a: 'SMB SaaS targets under 12 months; mid-market and enterprise SaaS typically target 12–18 months depending on net dollar retention.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const cac = parseDec(inputs, 'cac', 'CAC', { min: 1 });
      const arpu = parseDec(inputs, 'monthlyArpu', 'Monthly ARPU', { min: 0.01 });
      const gm = parseDec(inputs, 'grossMarginPct', 'Gross Margin', { min: 1, max: 100 });
      const sm = parseDec(inputs, 'salesMarketingSpend', 'Monthly S&M Spend', { required: false, allowNegative: false });
      [cac, arpu, gm, sm].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const monthlyGp = arpu.value!.mul(gm.value!.div(100));
      const paybackMonths = cac.value!.div(monthlyGp);
      const impliedNewCustomers = sm.value!.gt(0) ? sm.value!.div(cac.value!) : null;
      const firstYearNet = monthlyGp.mul(12).minus(cac.value!);

      if (paybackMonths.gt(18)) {
        warnings.push('CAC payback exceeds 18 months — working-capital strain will intensify during rapid customer growth.');
      }

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'CAC Payback Period',
          value: `${formatNumber(paybackMonths, 1)} months`,
          rawValue: paybackMonths.toDecimalPlaces(1).toNumber(),
          highlight: true,
          sublabel: `Monthly gross profit recovery: ${formatMoney(monthlyGp, currency)}/mo`,
        },
        metrics: [
          { label: 'Monthly Gross Profit / Customer', value: formatMoney(monthlyGp, currency), rawValue: monthlyGp.toDecimalPlaces(2).toNumber() },
          { label: '12-Month Net Cash Position / Customer', value: formatMoney(firstYearNet, currency), rawValue: firstYearNet.toDecimalPlaces(2).toNumber() },
          { label: 'Implied Monthly New Customers', value: impliedNewCustomers ? formatNumber(impliedNewCustomers, 1) : 'N/A', rawValue: impliedNewCustomers ? impliedNewCustomers.toDecimalPlaces(1).toNumber() : null },
          { label: 'Annualised Gross Profit / Customer', value: formatMoney(monthlyGp.mul(12), currency), rawValue: monthlyGp.mul(12).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Monthly gross profit per customer = ${formatMoney(arpu.value!, currency)} × ${gm.value!}% = ${formatMoney(monthlyGp, currency)}.`,
          `2. CAC payback = ${formatMoney(cac.value!, currency)} ÷ ${formatMoney(monthlyGp, currency)} = ${formatNumber(paybackMonths, 2)} months.`,
          `3. End of Year 1 net contribution per customer = (${formatMoney(monthlyGp, currency)} × 12) − ${formatMoney(cac.value!, currency)} = ${formatMoney(firstYearNet, currency)}.`,
        ],
        interpretation: `It takes ${formatNumber(paybackMonths, 1)} months of gross profit to recover each ${formatMoney(cac.value!, currency)} acquisition cost.`,
      };
    },
  },

  // 22. SaaS Churn Rate Calculator
  {
    id: 'saas-churn-rate',
    slug: 'saas-churn-rate',
    name: 'SaaS Churn Rate Calculator',
    shortName: 'SaaS Churn Rate',
    category: 'Website & SaaS Business',
    supportsCurrency: true,
    description:
      'Analyze monthly customer logo churn, gross MRR churn, Net Dollar Retention (NDR) including expansion MRR, and implied annualised retention.',
    formulaLabel: 'Logo Churn, Net MRR Churn & NDR',
    formulaText: 'Logo Churn = Churned / Starting  |  NDR = (Start MRR + Expansion − Churned MRR) / Start MRR',
    fields: [
      { key: 'startingCustomers', label: 'Starting Active Customers', type: 'number', min: 1, required: true },
      { key: 'churnedCustomers', label: 'Churned Customers (Month)', type: 'number', min: 0, required: true },
      { key: 'startingMrr', label: 'Starting MRR', type: 'number', unit: 'currency', min: 1, required: true },
      { key: 'churnedMrr', label: 'Churned & Contraction MRR', type: 'number', unit: 'currency', min: 0, required: true },
      { key: 'expansionMrr', label: 'Expansion / Upgrade MRR', type: 'number', unit: 'currency', min: 0, required: false },
    ],
    exampleInputs: { startingCustomers: 420, churnedCustomers: 9, startingMrr: 62000, churnedMrr: 1450, expansionMrr: 2100 },
    faqs: [
      {
        q: 'What does Negative Net MRR Churn mean?',
        a: 'When Expansion MRR from upgrades exceeds Churned + Contraction MRR, Net MRR Churn is negative and Net Dollar Retention exceeds 100%, meaning existing cohorts grow organically.',
      },
    ],
    compute: (inputs, currency) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const startCust = parseDec(inputs, 'startingCustomers', 'Starting Customers', { min: 1 });
      const churnCust = parseDec(inputs, 'churnedCustomers', 'Churned Customers', { allowNegative: false });
      const startMrr = parseDec(inputs, 'startingMrr', 'Starting MRR', { min: 1 });
      const churnMrr = parseDec(inputs, 'churnedMrr', 'Churned MRR', { allowNegative: false });
      const expMrr = parseDec(inputs, 'expansionMrr', 'Expansion MRR', { required: false, allowNegative: false });
      [startCust, churnCust, startMrr, churnMrr, expMrr].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);
      if (churnCust.value!.gt(startCust.value!)) return fail(['Churned Customers cannot exceed Starting Active Customers.']);
      if (churnMrr.value!.gt(startMrr.value!)) return fail(['Churned MRR cannot exceed Starting MRR.']);

      const logoChurn = churnCust.value!.div(startCust.value!).mul(100);
      const grossMrrChurn = churnMrr.value!.div(startMrr.value!).mul(100);
      const netMrrDelta = churnMrr.value!.minus(expMrr.value!);
      const netMrrChurn = netMrrDelta.div(startMrr.value!).mul(100);
      const monthlyNdr = new Decimal(100).minus(netMrrChurn);
      const annualLogoRetention = new Decimal(1).minus(logoChurn.div(100)).pow(12).mul(100);
      const annualNdr = monthlyNdr.div(100).pow(12).mul(100);

      if (logoChurn.gt(5)) warnings.push('Monthly logo churn above 5% compounds to severe annual customer attrition.');

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Monthly Logo Churn Rate',
          value: `${formatNumber(logoChurn, 2)}%`,
          rawValue: logoChurn.toDecimalPlaces(2).toNumber(),
          highlight: true,
          sublabel: `Net MRR Churn: ${formatNumber(netMrrChurn, 2)}% | Annualised NDR: ${formatNumber(annualNdr, 1)}%`,
        },
        metrics: [
          { label: 'Gross Monthly MRR Churn', value: `${formatNumber(grossMrrChurn, 2)}%`, rawValue: grossMrrChurn.toDecimalPlaces(2).toNumber() },
          { label: 'Net Monthly MRR Churn', value: `${formatNumber(netMrrChurn, 2)}%`, rawValue: netMrrChurn.toDecimalPlaces(2).toNumber() },
          { label: 'Annualised Logo Retention', value: `${formatNumber(annualLogoRetention, 1)}%`, rawValue: annualLogoRetention.toDecimalPlaces(1).toNumber() },
          { label: 'Net MRR Movement (Exp − Churn)', value: formatMoney(expMrr.value!.minus(churnMrr.value!), currency), rawValue: expMrr.value!.minus(churnMrr.value!).toDecimalPlaces(2).toNumber() },
        ],
        steps: [
          `1. Monthly logo churn = ${churnCust.value!} ÷ ${startCust.value!} = ${formatNumber(logoChurn, 2)}%.`,
          `2. Gross MRR churn = ${formatMoney(churnMrr.value!, currency)} ÷ ${formatMoney(startMrr.value!, currency)} = ${formatNumber(grossMrrChurn, 2)}%.`,
          `3. Net MRR churn = (${formatMoney(churnMrr.value!, currency)} − ${formatMoney(expMrr.value!, currency)}) ÷ ${formatMoney(startMrr.value!, currency)} = ${formatNumber(netMrrChurn, 2)}%.`,
          `4. Compounded 12-month NDR = (${formatNumber(monthlyNdr, 2)}%)^12 = ${formatNumber(annualNdr, 1)}%.`,
        ],
        interpretation: `Monthly logo churn is ${formatNumber(logoChurn, 2)}% (${formatNumber(annualLogoRetention, 1)}% annual retention), while expansion MRR brings net MRR churn to ${formatNumber(netMrrChurn, 2)}% (${formatNumber(annualNdr, 1)}% annualised NDR).`,
      };
    },
  },

  // 23. Currency Converter
  {
    id: 'currency-converter',
    slug: 'currency-converter',
    name: 'Currency Converter',
    shortName: 'Currency Converter',
    category: 'Other Financial Tools',
    supportsCurrency: false,
    description:
      'Convert monetary amounts across ISO 4217 currencies with explicit exchange-rate source attribution, timestamp tracking, and manual contract rate override. Never silently defaults to 1:1.',
    formulaLabel: 'ISO 4217 Cross-Currency Conversion',
    formulaText: 'Converted Amount = Transaction Amount × (Target Rate / Source Rate)  [Explicit Source & Timestamp Required]',
    fields: [
      { key: 'amount', label: 'Transaction Amount', type: 'number', min: 0, required: true },
      {
        key: 'fromCurrency',
        label: 'Transaction Currency (From)',
        type: 'select',
        required: true,
        options: [
          { value: 'USD', label: 'USD — US Dollar' },
          { value: 'EUR', label: 'EUR — Euro' },
          { value: 'GBP', label: 'GBP — British Pound' },
          { value: 'CHF', label: 'CHF — Swiss Franc' },
          { value: 'JPY', label: 'JPY — Japanese Yen' },
          { value: 'CAD', label: 'CAD — Canadian Dollar' },
          { value: 'AUD', label: 'AUD — Australian Dollar' },
          { value: 'SGD', label: 'SGD — Singapore Dollar' },
          { value: 'INR', label: 'INR — Indian Rupee' },
          { value: 'AED', label: 'AED — UAE Dirham' },
          { value: 'PKR', label: 'PKR — Pakistani Rupee' },
          { value: 'CNY', label: 'CNY — Chinese Yuan' },
          { value: 'SEK', label: 'SEK — Swedish Krona' },
          { value: 'ZAR', label: 'ZAR — South African Rand' },
          { value: 'BRL', label: 'BRL — Brazilian Real' },
        ],
      },
      {
        key: 'toCurrency',
        label: 'Presentation Currency (To)',
        type: 'select',
        required: true,
        options: [
          { value: 'EUR', label: 'EUR — Euro' },
          { value: 'USD', label: 'USD — US Dollar' },
          { value: 'GBP', label: 'GBP — British Pound' },
          { value: 'CHF', label: 'CHF — Swiss Franc' },
          { value: 'JPY', label: 'JPY — Japanese Yen' },
          { value: 'CAD', label: 'CAD — Canadian Dollar' },
          { value: 'AUD', label: 'AUD — Australian Dollar' },
          { value: 'SGD', label: 'SGD — Singapore Dollar' },
          { value: 'INR', label: 'INR — Indian Rupee' },
          { value: 'AED', label: 'AED — UAE Dirham' },
          { value: 'PKR', label: 'PKR — Pakistani Rupee' },
          { value: 'CNY', label: 'CNY — Chinese Yuan' },
          { value: 'SEK', label: 'SEK — Swedish Krona' },
          { value: 'ZAR', label: 'ZAR — South African Rand' },
          { value: 'BRL', label: 'BRL — Brazilian Real' },
        ],
      },
      { key: 'manualRate', label: 'Optional Verified Contract / Closing Rate', type: 'number', min: 0, required: false, helper: 'Leave blank to use live FX feed; overrides feed when provided.' },
    ],
    exampleInputs: { amount: 10000, fromCurrency: 'USD', toCurrency: 'EUR', manualRate: '' },
    faqs: [
      {
        q: 'Why does CalcuAudit refuse to assume a 1:1 rate if a currency pair is unavailable?',
        a: 'In financial reporting and auditing (IAS 21), silent 1:1 fallbacks distort balances. If a feed lacks a currency pair, CalcuAudit flags it explicitly and accepts a documented spot or closing rate.',
      },
    ],
    compute: (inputs, _currency, fxSnapshot) => {
      const errors: string[] = [];
      const amt = parseDec(inputs, 'amount', 'Transaction Amount', { allowNegative: false });
      const manual = parseDec(inputs, 'manualRate', 'Manual Contract Rate', { required: false, allowNegative: false });
      [amt, manual].forEach((r) => r.error && errors.push(r.error));
      if (errors.length) return fail(errors);

      const from = String(inputs.fromCurrency || 'USD').toUpperCase();
      const to = String(inputs.toCurrency || 'EUR').toUpperCase();
      const customRate = manual.value && manual.value.gt(0) ? manual.value.toNumber() : null;
      const conv = convertCurrency(amt.value!.toString(), from, to, fxSnapshot ?? null, customRate);

      if (conv.convertedAmount === null || conv.appliedRate === null) {
        return {
          valid: false,
          errors: [conv.warning ?? `No verified exchange rate available for ${from}/${to}.`],
          warnings: [],
          metrics: [],
          steps: [],
          interpretation: '',
        };
      }

      const invRate = new Decimal(1).div(new Decimal(conv.appliedRate));

      return {
        valid: true,
        errors: [],
        warnings: conv.warning ? [conv.warning] : [],
        primaryMetric: {
          label: `Converted Amount (${to})`,
          value: formatMoney(conv.convertedAmount, to, { showCode: true }),
          rawValue: Number(conv.convertedAmount),
          highlight: true,
          sublabel: `1 ${from} = ${conv.appliedRate} ${to} · Source: ${conv.source} (${conv.asOfDate})`,
        },
        metrics: [
          { label: `Source Amount (${from})`, value: formatMoney(amt.value!, from, { showCode: true }), rawValue: amt.value!.toNumber() },
          { label: `Exchange Rate (${from}/${to})`, value: conv.appliedRate, rawValue: Number(conv.appliedRate) },
          { label: `Inverse Rate (${to}/${from})`, value: invRate.toDecimalPlaces(6).toString(), rawValue: invRate.toDecimalPlaces(6).toNumber() },
          { label: 'Rate Reference Date', value: conv.asOfDate, rawValue: null },
        ],
        steps: [
          `1. Transaction amount: ${formatMoney(amt.value!, from, { showCode: true })}.`,
          `2. Verified FX rate (${conv.source}, ${conv.asOfDate}): 1 ${from} = ${conv.appliedRate} ${to}.`,
          `3. Converted presentation amount = ${amt.value!.toString()} × ${conv.appliedRate} = ${formatMoney(conv.convertedAmount, to, { showCode: true })}.`,
        ],
        interpretation: `${formatMoney(amt.value!, from, { showCode: true })} translates to ${formatMoney(conv.convertedAmount, to, { showCode: true })} using the ${conv.source} rate as of ${conv.asOfDate}.`,
      };
    },
  },

  // 24. Statistics Analyzer
  {
    id: 'statistics-analyzer',
    slug: 'statistics-analyzer',
    name: 'Statistics Analyzer',
    shortName: 'Statistics Analyzer',
    category: 'Other Financial Tools',
    supportsCurrency: false,
    description:
      'Compute descriptive statistics for financial datasets and audit populations: count, sum, mean, median, quartiles, IQR, sample/population standard deviation, variance, skewness, and outlier detection (1.5×IQR rule).',
    formulaLabel: 'Descriptive & Outlier Statistics',
    formulaText: 'Mean = Σx / n  |  Sample StdDev s = √[Σ(x − x̄)² / (n − 1)]  |  Outliers: x < Q1 − 1.5·IQR or x > Q3 + 1.5·IQR',
    fields: [
      {
        key: 'dataset',
        label: 'Numeric Series (comma, space, or newline separated)',
        type: 'text',
        placeholder: '1250, 1400, 1380, 1520, 4900, 1410, 1395',
        helper: 'Paste invoice amounts, monthly revenue figures, or audit sample values.',
        required: true,
      },
    ],
    exampleInputs: {
      dataset: '12400, 13150, 12890, 13400, 12750, 13900, 14100, 29500, 13200, 12950',
    },
    faqs: [
      {
        q: 'How are outliers identified?',
        a: 'CalcuAudit uses Tukey’s fences: values below Q1 − 1.5×IQR or above Q3 + 1.5×IQR are flagged for audit investigation.',
      },
    ],
    compute: (inputs) => {
      const raw = String(inputs.dataset ?? '').trim();
      if (!raw) return fail(['Enter at least two numeric values separated by commas, spaces, or line breaks.']);

      const tokens = raw.split(/[\s,;]+/).filter(Boolean);
      const parsed: Decimal[] = [];
      for (const tok of tokens) {
        if (isNaN(Number(tok))) {
          return fail([`Invalid numeric token "${tok}". Only numbers are allowed.`]);
        }
        const d = new Decimal(tok);
        if (!d.isFinite()) return fail([`Non-finite number "${tok}" is not allowed.`]);
        parsed.push(d);
      }
      if (parsed.length < 2) {
        return fail(['Provide at least 2 numeric observations to compute variance and dispersion.']);
      }

      const sorted = [...parsed].sort((a, b) => a.comparedTo(b));
      const n = sorted.length;
      const sum = sorted.reduce((acc, v) => acc.plus(v), new Decimal(0));
      const mean = sum.div(n);

      const percentile = (p: number): Decimal => {
        const idx = (p / 100) * (n - 1);
        const lo = Math.floor(idx);
        const hi = Math.ceil(idx);
        if (lo === hi) return sorted[lo];
        return sorted[lo].plus(sorted[hi].minus(sorted[lo]).mul(idx - lo));
      };

      const q1 = percentile(25);
      const median = percentile(50);
      const q3 = percentile(75);
      const iqr = q3.minus(q1);
      const lowerFence = q1.minus(iqr.mul(1.5));
      const upperFence = q3.plus(iqr.mul(1.5));
      const outliers = sorted.filter((v) => v.lt(lowerFence) || v.gt(upperFence));

      const sumSqDiff = sorted.reduce((acc, v) => acc.plus(v.minus(mean).pow(2)), new Decimal(0));
      const popVariance = sumSqDiff.div(n);
      const sampleVariance = sumSqDiff.div(n - 1);
      const popStd = popVariance.sqrt();
      const sampleStd = sampleVariance.sqrt();
      const cv = mean.eq(0) ? null : sampleStd.div(mean.abs()).mul(100);

      const warnings: string[] = [];
      if (outliers.length > 0) {
        warnings.push(`${outliers.length} statistical outlier(s) detected outside [${formatNumber(lowerFence, 2)}, ${formatNumber(upperFence, 2)}]: ${outliers.map((o) => formatNumber(o, 2)).join(', ')}.`);
      }

      return {
        valid: true,
        errors: [],
        warnings,
        primaryMetric: {
          label: 'Arithmetic Mean (Average)',
          value: formatNumber(mean, 4),
          rawValue: mean.toDecimalPlaces(4).toNumber(),
          highlight: true,
          sublabel: `Median: ${formatNumber(median, 4)} | Sample StdDev: ${formatNumber(sampleStd, 4)} (n = ${n})`,
        },
        metrics: [
          { label: 'Count (n)', value: `${n}`, rawValue: n },
          { label: 'Sum (Σx)', value: formatNumber(sum, 2), rawValue: sum.toDecimalPlaces(2).toNumber() },
          { label: 'Median (Q2)', value: formatNumber(median, 4), rawValue: median.toDecimalPlaces(4).toNumber() },
          { label: 'Sample Std. Deviation (s)', value: formatNumber(sampleStd, 4), rawValue: sampleStd.toDecimalPlaces(4).toNumber() },
          { label: 'Population Std. Deviation (σ)', value: formatNumber(popStd, 4), rawValue: popStd.toDecimalPlaces(4).toNumber() },
          { label: 'Range (Min → Max)', value: `${formatNumber(sorted[0], 2)} → ${formatNumber(sorted[n - 1], 2)}`, rawValue: sorted[n - 1].minus(sorted[0]).toNumber() },
          { label: 'IQR (Q3 − Q1)', value: formatNumber(iqr, 4), rawValue: iqr.toDecimalPlaces(4).toNumber() },
          { label: 'Coeff. of Variation (CV)', value: cv ? `${formatNumber(cv, 2)}%` : 'N/A', rawValue: cv ? cv.toDecimalPlaces(2).toNumber() : null },
        ],
        steps: [
          `1. Sorted ${n} observations from ${formatNumber(sorted[0], 2)} to ${formatNumber(sorted[n - 1], 2)}; Sum = ${formatNumber(sum, 2)}.`,
          `2. Mean = ${formatNumber(mean, 4)}; Quartiles Q1 = ${formatNumber(q1, 4)}, Median = ${formatNumber(median, 4)}, Q3 = ${formatNumber(q3, 4)}, IQR = ${formatNumber(iqr, 4)}.`,
          `3. Sample variance = ${formatNumber(sampleVariance, 4)}, Sample StdDev = ${formatNumber(sampleStd, 4)}.`,
          `4. Tukey outlier fences: [${formatNumber(lowerFence, 2)}, ${formatNumber(upperFence, 2)}] → ${outliers.length} flagged value(s).`,
        ],
        interpretation: `Across ${n} observations, the mean is ${formatNumber(mean, 2)} (median ${formatNumber(median, 2)}) with sample standard deviation ${formatNumber(sampleStd, 2)}. ${outliers.length > 0 ? `${outliers.length} outlier(s) warrant review.` : 'No statistical outliers detected under the 1.5×IQR fence.'}`,
        chartData: parsed.map((v, idx) => ({
          name: `#${idx + 1}`,
          Value: v.toDecimalPlaces(2).toNumber(),
          Mean: mean.toDecimalPlaces(2).toNumber(),
        })),
        chartKeys: [
          { key: 'Value', label: 'Observation', color: '#1E3A8A' },
          { key: 'Mean', label: 'Dataset Mean', color: '#B45309' },
        ],
      };
    },
  },
];

export const CALCULATOR_CATEGORIES: CalculatorCategory[] = [
  'Freelancing & Platform Fees',
  'Loans & Personal Finance',
  'Business & Financial Performance',
  'Website & SaaS Business',
  'Other Financial Tools',
];

export function getCalculatorById(id: string): CalculatorDefinition | undefined {
  return CALCULATORS.find((c) => c.id === id || c.slug === id);
}
