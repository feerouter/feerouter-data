import { describe, expect, it } from 'vitest';
import {
  evaluateBillingScenario,
  getJurisdiction,
  JURISDICTIONS,
} from '../src/billing-tco';
import { evaluateTreasuryScenario } from '../src/treasury-fx';
import { evaluateHiringScenario } from '../src/hiring-eor';
import { buildFeeAuditRows, computeChartGeometry } from '../src/fee-audit';
import type { BillingScenarioInput } from '../src/types';

function makeBillingInput(overrides: Partial<BillingScenarioInput> = {}): BillingScenarioInput {
  return {
    countryCode: 'US',
    monthlyRevenueUSD: 10000,
    averageOrderValueUSD: 49,
    internationalSharePct: 50,
    subscriptionSharePct: 80,
    refundRatePct: 2,
    payoutCurrencyMode: 'usd',
    includeSelfManagedTaxComplianceCost: true,
    ...overrides,
  };
}

describe('Billing & US Entity TCO Engine', () => {
  it('auto-selects optimal Polar.sh tier across MRR levels', () => {
    const low = evaluateBillingScenario(
      makeBillingInput({ monthlyRevenueUSD: 500, averageOrderValueUSD: 25 }),
    );
    expect(low.evaluations.find((e) => e.id === 'polar')?.selectedSubTier).toBe('Starter');

    const mid = evaluateBillingScenario(
      makeBillingInput({ monthlyRevenueUSD: 5000, averageOrderValueUSD: 25 }),
    );
    expect(mid.evaluations.find((e) => e.id === 'polar')?.selectedSubTier).toBe('Pro');

    const growth = evaluateBillingScenario(
      makeBillingInput({ monthlyRevenueUSD: 60000, averageOrderValueUSD: 25 }),
    );
    expect(growth.evaluations.find((e) => e.id === 'polar')?.selectedSubTier).toBe('Growth');

    const scale = evaluateBillingScenario(
      makeBillingInput({ monthlyRevenueUSD: 200000, averageOrderValueUSD: 25 }),
    );
    expect(scale.evaluations.find((e) => e.id === 'polar')?.selectedSubTier).toBe('Scale');
  });

  it('correctly models Taiwan eligibility gates (Stripe blocked locally, US LLC + MoR open)', () => {
    const tw = evaluateBillingScenario(
      makeBillingInput({
        countryCode: 'TW',
        monthlyRevenueUSD: 25000,
        payoutCurrencyMode: 'local',
      }),
    );

    const stripeDirect = tw.evaluations.find((e) => e.id === 'stripe_direct');
    const stripeManaged = tw.evaluations.find((e) => e.id === 'stripe_managed');
    const paddle = tw.evaluations.find((e) => e.id === 'paddle');
    const polar = tw.evaluations.find((e) => e.id === 'polar');
    const firstbase = tw.evaluations.find((e) => e.id === 'firstbase_wy_airwallex');

    expect(stripeDirect?.eligible).toBe(false);
    expect(stripeManaged?.eligible).toBe(false);
    expect(paddle?.eligible).toBe(true);
    expect(polar?.eligible).toBe(true);
    expect(firstbase?.eligible).toBe(true);
  });

  it('models 2026 Delaware $400 franchise tax vs Wyoming $62.25 and Form 5472 costs accurately', () => {
    const tw = evaluateBillingScenario(
      makeBillingInput({
        countryCode: 'TW',
        monthlyRevenueUSD: 20000,
        payoutCurrencyMode: 'usd',
      }),
    );
    const atlasDe = tw.evaluations.find((e) => e.id === 'stripe_atlas_de');
    const firstbaseWy = tw.evaluations.find((e) => e.id === 'firstbase_wy_airwallex');

    expect(atlasDe).toBeDefined();
    expect(firstbaseWy).toBeDefined();
    expect(atlasDe!.year2TotalCostUSD - firstbaseWy!.year2TotalCostUSD).toBeCloseTo(138.75, 2);
    expect(atlasDe!.breakdown.atlasCreditsApplied24mUSD).toBe(2500);
    expect(atlasDe!.year1TotalCostUSD).toBeLessThan(firstbaseWy!.year1TotalCostUSD);
  });

  it('exposes heavy fixed-cent drag (>5.5%) on $9 micro-transactions', () => {
    const micro = evaluateBillingScenario(
      makeBillingInput({
        countryCode: 'US',
        monthlyRevenueUSD: 9000,
        averageOrderValueUSD: 9,
      }),
    );
    const paddle = micro.evaluations.find((e) => e.id === 'paddle')!;
    expect(paddle.breakdown.fixedTransactionDragUSD).toBeCloseTo(500, 1);
    expect(paddle.breakdown.fixedTransactionDragUSD / 9000).toBeGreaterThan(0.055);
  });

  it('verifies Lemon Squeezy legacy baseline is deprecated and never selected as active winner', () => {
    const res = evaluateBillingScenario(makeBillingInput({ countryCode: 'TW', monthlyRevenueUSD: 15000 }));
    expect(res.legacyLemonSqueezy.status).toBe('deprecated');
    expect(res.winner.status).toBe('active');
    expect(res.winner.id).not.toBe('lemon_squeezy_legacy');
    expect(res.annualSavingsVsLemonSqueezyUSD).toBeGreaterThan(0);
  });

  it('provides clean break-even curve checkpoints: US-centric USD treasury crosses over while heavy-intl local-FX keeps MoR ahead', () => {
    const heavyIntlLocal = evaluateBillingScenario(
      makeBillingInput({
        countryCode: 'TW',
        monthlyRevenueUSD: 50000,
        internationalSharePct: 75,
        payoutCurrencyMode: 'local',
        includeSelfManagedTaxComplianceCost: true,
      }),
    );
    expect(heavyIntlLocal.breakEvenCurve.length).toBeGreaterThanOrEqual(10);
    expect(heavyIntlLocal.bestMor.total24mCostUSD).toBeLessThan(heavyIntlLocal.bestUsEntityStack.total24mCostUSD);

    const usMarketUsdTreasury = evaluateBillingScenario(
      makeBillingInput({
        countryCode: 'TW',
        monthlyRevenueUSD: 50000,
        averageOrderValueUSD: 79,
        internationalSharePct: 15,
        subscriptionSharePct: 50,
        payoutCurrencyMode: 'usd',
        includeSelfManagedTaxComplianceCost: false,
      }),
    );
    expect(usMarketUsdTreasury.entityBreakEvenMrrUSD).not.toBeNull();
    expect(usMarketUsdTreasury.bestUsEntityStack.total24mCostUSD).toBeLessThan(
      usMarketUsdTreasury.bestMor.total24mCostUSD,
    );
  });

  it('resolves US founders as exempt from foreign Form 5472 filing overhead', () => {
    const usSpec = getJurisdiction('US');
    expect(usSpec.stripeDirectSupported).toBe(true);
    expect(usSpec.stripeManagedSupported).toBe(true);

    const usEval = evaluateBillingScenario(makeBillingInput({ countryCode: 'US', monthlyRevenueUSD: 25000 }));
    const twEval = evaluateBillingScenario(makeBillingInput({ countryCode: 'TW', monthlyRevenueUSD: 25000 }));
    const usFirstbase = usEval.evaluations.find((e) => e.id === 'firstbase_wy_airwallex')!;
    const twFirstbase = twEval.evaluations.find((e) => e.id === 'firstbase_wy_airwallex')!;
    expect(twFirstbase.breakdown.entityFormationOrRenewal24mUSD - usFirstbase.breakdown.entityFormationOrRenewal24mUSD).toBe(900);
  });
});

describe('Treasury FX & Multi-Currency Banking Engine', () => {
  it('ranks Airwallex & Wise vastly cheaper than Traditional SWIFT banks', () => {
    const evals = evaluateTreasuryScenario({
      monthlyConversionUSD: 40000,
      majorCurrencySharePct: 80,
      monthlyLocalTransfers: 15,
      monthlySwiftWires: 0,
      hasUsEntity: false,
    });

    const mercury = evals.find((e) => e.id === 'mercury')!;
    const airwallex = evals.find((e) => e.id === 'airwallex')!;
    const wise = evals.find((e) => e.id === 'wise_business')!;
    const swift = evals.find((e) => e.id === 'traditional_swift_bank')!;

    expect(mercury.eligible).toBe(false);
    expect(airwallex.eligible).toBe(true);
    expect(wise.eligible).toBe(true);
    expect(airwallex.savingsVsSwift12mUSD).toBeGreaterThan(10000);
    expect(wise.savingsVsSwift12mUSD).toBeGreaterThan(10000);
    expect(swift.total12mCostUSD).toBeGreaterThan(airwallex.total12mCostUSD * 3);
  });
});

describe('Global Contractor & EOR Hiring Engine', () => {
  it('blocks batch payout tools when EOR employees or legal indemnity are required', () => {
    const eorRun = evaluateHiringScenario({
      contractorCount: 2,
      eorEmployeeCount: 3,
      avgMonthlyPayrollPerPersonUSD: 5000,
      fxMixPct: 100,
      billingCadence: 'monthly',
      requiresLegalEmploymentIndemnity: true,
    });

    const wiseBatch = eorRun.find((e) => e.id === 'wise_batch')!;
    const deel = eorRun.find((e) => e.id === 'deel')!;
    const remote = eorRun.find((e) => e.id === 'remote')!;

    expect(wiseBatch.eligible).toBe(false);
    expect(deel.eligible).toBe(true);
    expect(remote.eligible).toBe(true);
    expect(deel.totalMonthlyFeeCostUSD).toBeLessThan(remote.totalMonthlyFeeCostUSD);
  });
});

describe('CFO Fee Audit Ledger & Feature Parity Filters', () => {
  it('reconciles 10-line CFO audit ledger within rounding tolerance & builds SVG chart geometry', () => {
    const res = evaluateBillingScenario(makeBillingInput({ countryCode: 'TW', monthlyRevenueUSD: 25000 }));
    const firstbase = res.evaluations.find((e) => e.id === 'firstbase_wy_airwallex')!;
    const rows = buildFeeAuditRows(firstbase);
    const sum = rows.reduce((acc, r) => acc + r.total24mUSD, 0);
    expect(Math.abs(sum - firstbase.total24mCostUSD)).toBeLessThanOrEqual(5);

    const geom = computeChartGeometry(res.breakEvenCurve, 25000);
    expect(geom.yTicks.length).toBe(5);
    expect(geom.currentMrrX).not.toBeNull();
  });

  it('models Lemon Squeezy Year-1 1.5% MoR promo cliff on Stripe Managed Payments', () => {
    const baseGb = makeBillingInput({
      countryCode: 'GB',
      monthlyRevenueUSD: 15000,
      averageOrderValueUSD: 39,
      applyLsMigrationPromo: false,
    });
    const promoGb = makeBillingInput({
      ...baseGb,
      applyLsMigrationPromo: true,
    });

    const stdSm = evaluateBillingScenario(baseGb).evaluations.find((e) => e.id === 'stripe_managed')!;
    const prmSm = evaluateBillingScenario(promoGb).evaluations.find((e) => e.id === 'stripe_managed')!;

    expect(prmSm.breakdown.promoDiscount24mUSD).toBeCloseTo(3600, 1);
    expect(stdSm.year1TotalCostUSD - prmSm.year1TotalCostUSD).toBeCloseTo(3600, 1);
    expect(prmSm.year2TotalCostUSD).toBeCloseTo(stdSm.year2TotalCostUSD, 1);
    expect(buildFeeAuditRows(prmSm).some((r) => r.isCredit && r.total24mUSD === -3600)).toBe(true);
  });

  it('filters providers by PayPal subscriptions, license keys, maturity, and models +$49/mo external affiliate cost', () => {
    const filtered = evaluateBillingScenario(
      makeBillingInput({
        countryCode: 'GB',
        monthlyRevenueUSD: 20000,
        requirePayPalSubscriptions: true,
        requireLicenseKeys: true,
        establishedVendorsOnly: true,
        includeAffiliateSoftwareCost: true,
      }),
    );

    expect(filtered.evaluations.find((e) => e.id === 'creem')!.eligible).toBe(false);
    expect(filtered.evaluations.find((e) => e.id === 'paddle')!.eligible).toBe(false);
    expect(filtered.evaluations.find((e) => e.id === 'polar')!.eligible).toBe(false);
    expect(filtered.winner.id).toBe('fastspring');

    const paddleAff = evaluateBillingScenario(
      makeBillingInput({ countryCode: 'US', monthlyRevenueUSD: 20000, includeAffiliateSoftwareCost: true }),
    ).evaluations.find((e) => e.id === 'paddle')!;
    expect(paddleAff.breakdown.affiliateSoftwareMonthlyUSD).toBe(49);

    const creemAff = evaluateBillingScenario(
      makeBillingInput({ countryCode: 'US', monthlyRevenueUSD: 20000, includeAffiliateSoftwareCost: true }),
    ).evaluations.find((e) => e.id === 'creem')!;
    expect(creemAff.breakdown.affiliateSoftwareMonthlyUSD).toBe(100);
  });

  it('computes 24m Treasury FX savings on local currency settlement vs USD holding', () => {
    const localSettled = evaluateBillingScenario(
      makeBillingInput({ countryCode: 'GB', monthlyRevenueUSD: 30000, payoutCurrencyMode: 'local' }),
    );
    const usdSettled = evaluateBillingScenario(
      makeBillingInput({ countryCode: 'GB', monthlyRevenueUSD: 30000, payoutCurrencyMode: 'usd' }),
    );
    expect(localSettled.usdTreasurySavings24mUSD).toBeGreaterThan(1000);
    expect(usdSettled.usdTreasurySavings24mUSD).toBe(0);
  });

  it('orders US first and verifies Stripe Managed Payments jurisdiction flags across all 20 countries', () => {
    expect(JURISDICTIONS[0].code).toBe('US');
    const supported = ['US', 'GB', 'DE', 'CA', 'AU', 'SG', 'FR', 'NL', 'JP', 'HK', 'PL'];
    for (const code of supported) {
      expect(getJurisdiction(code).stripeManagedSupported).toBe(true);
    }
    const excluded = ['IN', 'BR', 'MX', 'KR', 'TW', 'MY', 'AE', 'ID', 'VN'];
    for (const code of excluded) {
      expect(getJurisdiction(code).stripeManagedSupported).toBe(false);
    }
    expect(getJurisdiction('KR').wiseBusinessSupported).toBe(true);
    expect(getJurisdiction('VN').wiseBusinessSupported).toBe(false);
  });
});
