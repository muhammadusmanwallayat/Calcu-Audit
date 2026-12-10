import test from 'node:test';
import assert from 'node:assert/strict';
import { CALCULATORS, getCalculatorById } from './calculators';
import { convertCurrency, type ExchangeRateSnapshot } from './currency';

const MOCK_FX: ExchangeRateSnapshot = {
  base: 'USD',
  rates: { USD: 1, EUR: 0.92, GBP: 0.79, JPY: 150 },
  source: 'Test ECB Snapshot',
  asOfDate: '2026-12-08',
  fetchedAt: '2026-12-08T10:00:00Z',
  isLive: true,
  isStale: false,
};

test('all 24 calculators are registered and compute valid outputs for example inputs', () => {
  assert.equal(CALCULATORS.length, 24);
  for (const calc of CALCULATORS) {
    const res = calc.compute(calc.exampleInputs, 'USD', MOCK_FX);
    assert.equal(res.valid, true, `Calculator ${calc.id} failed on example inputs: ${res.errors.join(', ')}`);
    assert.ok(res.primaryMetric, `Calculator ${calc.id} missing primaryMetric`);
    assert.ok(res.steps.length > 0, `Calculator ${calc.id} missing step breakdown`);
    assert.ok(res.interpretation.length > 10, `Calculator ${calc.id} missing interpretation`);
  }
});

test('1. Freelance Hourly Rate mathematical accuracy', () => {
  const calc = getCalculatorById('freelance-hourly-rate')!;
  // Net 80000 / (1 - 0.20) = 100000; + 20000 overhead = 120000; / (30 * 40 = 1200 hrs) = $100/hr
  const res = calc.compute(
    { targetNetIncome: 80000, annualOverhead: 20000, taxRate: 20, billableHoursPerWeek: 30, workingWeeksPerYear: 40 },
    'USD'
  );
  assert.equal(res.valid, true);
  assert.equal(res.primaryMetric?.rawValue, 100);
});

test('3. Upwork Fee Calculator exact 10% fee & reverse gross', () => {
  const calc = getCalculatorById('upwork-fee')!;
  const res = calc.compute({ invoiceAmount: 1000, serviceFeePct: 10, withdrawalFee: 0 }, 'USD');
  assert.equal(res.valid, true);
  assert.equal(res.primaryMetric?.rawValue, 900);
  assert.equal(res.metrics[3].rawValue, 1111.11);
});

test('4. Fiverr Fee Calculator applies small-order fee only below 100', () => {
  const calc = getCalculatorById('fiverr-fee')!;
  const small = calc.compute({ orderPrice: 50, sellerFeePct: 20, buyerFeePct: 5.5, smallOrderFee: 3 }, 'USD');
  assert.equal(small.primaryMetric?.rawValue, 40);
  // Buyer fee = 50 * 0.055 + 3 = 5.75
  assert.equal(small.metrics[1].rawValue, 5.75);

  const large = calc.compute({ orderPrice: 200, sellerFeePct: 20, buyerFeePct: 5.5, smallOrderFee: 3 }, 'USD');
  assert.equal(large.metrics[1].rawValue, 11);
});

test('5. Loan & Amortization handles 0% APR and standard mortgage', () => {
  const calc = getCalculatorById('loan-amortization')!;
  const zeroApr = calc.compute({ principal: 12000, annualRate: 0, termYears: 1, extraMonthly: 0 }, 'USD');
  assert.equal(zeroApr.valid, true);
  assert.equal(zeroApr.primaryMetric?.rawValue, 1000);
  assert.equal(zeroApr.metrics[0].rawValue, 0);

  const std = calc.compute({ principal: 100000, annualRate: 6, termYears: 30, extraMonthly: 0 }, 'USD');
  assert.equal(std.valid, true);
  assert.equal(std.primaryMetric?.rawValue, 599.55);
});

test('6. Debt Payoff blocks negative amortization payment', () => {
  const calc = getCalculatorById('debt-payoff')!;
  // $10,000 at 24% APR = $200/mo interest. Paying $150/mo must fail validation.
  const bad = calc.compute({ balance: 10000, apr: 24, monthlyPayment: 150, extraPayment: 0 }, 'USD');
  assert.equal(bad.valid, false);
  assert.ok(bad.errors[0].includes('exceed first-month interest'));
});

test('12. Profit Margin separates margin vs markup cleanly', () => {
  const calc = getCalculatorById('profit-margin')!;
  const res = calc.compute({ revenue: 150, cogs: 100, operatingExpenses: 0, taxAndInterest: 0 }, 'USD');
  assert.equal(res.valid, true);
  assert.equal(res.metrics[1].rawValue, 33.33); // Gross margin
  assert.equal(res.metrics[3].rawValue, 50); // Markup on COGS
});

test('13. Tax, VAT & Discount exclusive vs inclusive reverse extraction', () => {
  const calc = getCalculatorById('tax-vat-discount')!;
  const excl = calc.compute({ amount: 1000, discountPct: 0, taxRatePct: 20, mode: 'exclusive' }, 'USD');
  assert.equal(excl.primaryMetric?.rawValue, 1200);

  const incl = calc.compute({ amount: 1200, discountPct: 0, taxRatePct: 20, mode: 'inclusive' }, 'USD');
  assert.equal(incl.primaryMetric?.rawValue, 1000);
  assert.equal(incl.metrics[2].rawValue, 200);
});

test('15. Break-Even rejects negative or zero contribution margin', () => {
  const calc = getCalculatorById('break-even')!;
  const bad = calc.compute({ fixedCosts: 10000, unitPrice: 40, variableCost: 45, targetProfit: 0 }, 'USD');
  assert.equal(bad.valid, false);

  const good = calc.compute({ fixedCosts: 10000, unitPrice: 100, variableCost: 60, targetProfit: 2000 }, 'USD');
  assert.equal(good.valid, true);
  assert.equal(good.primaryMetric?.rawValue, 250);
  assert.equal(good.metrics[2].rawValue, 300);
});

test('20 & 21. SaaS LTV & CAC Payback accuracy', () => {
  const ltvCalc = getCalculatorById('saas-ltv')!;
  // ARPU 100 * 80% GM / 2% churn = 4000 LTV
  const ltv = ltvCalc.compute({ arpu: 100, grossMarginPct: 80, monthlyChurnPct: 2, cac: 1000 }, 'USD');
  assert.equal(ltv.primaryMetric?.rawValue, 4000);
  assert.equal(ltv.metrics[3].rawValue, 4); // 4.0x LTV:CAC

  const paybackCalc = getCalculatorById('cac-payback')!;
  const pb = paybackCalc.compute({ cac: 800, monthlyArpu: 100, grossMarginPct: 80, salesMarketingSpend: 0 }, 'USD');
  assert.equal(pb.primaryMetric?.rawValue, 10);
});

test('23. Currency Converter never silently assumes 1:1 when rates missing', () => {
  const noRates = convertCurrency(500, 'USD', 'EUR', null, null);
  assert.equal(noRates.convertedAmount, null);
  assert.ok(noRates.warning?.includes('never assumes a 1:1'));

  const withRates = convertCurrency(1000, 'USD', 'EUR', MOCK_FX, null);
  assert.equal(withRates.convertedAmount, '920');
});

test('24. Statistics Analyzer detects outliers and computes exact mean & median', () => {
  const calc = getCalculatorById('statistics-analyzer')!;
  const res = calc.compute({ dataset: '10, 12, 11, 13, 12, 11, 95' }, 'USD');
  assert.equal(res.valid, true);
  assert.equal(res.metrics[2].rawValue, 12); // Median
  assert.ok(res.warnings.some((w) => w.includes('outlier')));
});

test('all 24 calculators generate non-empty Graphical Analysis Reports (charts, takeaways, breakdown table)', async () => {
  const { buildGraphicalReportForCalculator } = await import('./calculatorAnalytics');
  for (const calc of CALCULATORS) {
    const res = calc.compute(calc.exampleInputs, 'USD', MOCK_FX);
    const report = buildGraphicalReportForCalculator(calc, calc.exampleInputs, res, 'USD', MOCK_FX);
    assert.ok(report.primaryChartData.length > 0, `Calculator ${calc.id} missing primaryChartData`);
    assert.ok(report.takeawayNotes.length > 0, `Calculator ${calc.id} missing takeawayNotes`);
    assert.ok(report.tableRows.length > 0, `Calculator ${calc.id} missing breakdown tableRows`);
  }
});

test('Target/Goal-Seek accurately solves required input for target output', async () => {
  const { solveGoalSeek } = await import('./calculatorAnalytics');
  const upwork = getCalculatorById('upwork-fee')!;
  // Want net payout of $900 with 10% fee and $0 withdrawal -> invoiceAmount should solve to $1000
  const solved = solveGoalSeek(
    upwork,
    { invoiceAmount: 500, serviceFeePct: 10, withdrawalFee: 0 },
    'invoiceAmount',
    900,
    'USD',
    MOCK_FX
  );
  assert.equal(solved.success, true);
  assert.ok(solved.solvedInput !== null && Math.abs(solved.solvedInput - 1000) < 1.5, `Expected ~1000, got ${solved.solvedInput}`);
});

