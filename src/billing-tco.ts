import providersData from '../data/payment_mor_providers.json';
import entityStacksData from '../data/us_entity_stacks.json';
import jurisdictionsData from '../data/founder_jurisdictions.json';
import type {
  BillingRouteEvaluation,
  BillingRouterSummary,
  BillingScenarioInput,
  BreakEvenCurvePoint,
  JurisdictionSpec,
} from './types';

interface PolarTier {
  name: string;
  monthlyFeeUSD: number;
  percentage: number;
  fixedUSD: number;
}

interface MorProviderJson {
  id: string;
  vendorId: string;
  name: string;
  shortName: string;
  modelType: 'mor' | 'processor';
  status: 'active' | 'deprecated';
  established: boolean;
  globalTaxHandled: boolean;
  supportsPayPalSubscriptions: boolean;
  supportsLicenseKeys: boolean;
  supportsBuiltInAffiliates: boolean;
  builtInAffiliateExtraPct?: number;
  tiers?: PolarTier[];
  monthlyPlatformFeeUSD: number;
  basePercentage: number;
  baseFixedUSD: number;
  internationalCardSurchargePct: number;
  currencyConversionSurchargePct: number;
  subscriptionBillingSurchargePct: number;
  taxCalculationSurchargePct: number;
  payoutFxMarkupPct: number;
  payoutFixedUSD: number;
  payoutMonthlyActiveFeeUSD: number;
  payoutVariablePct: number;
  refundFeePolicy: 'retains_fixed' | 'retains_full';
  refundExtraFlatFeeUSD?: number;
  chargebackFeeUSD: number;
  notes: string;
}

interface UsEntityStackJson {
  id: string;
  vendorId: string;
  bankingVendorId: string;
  name: string;
  shortName: string;
  state: string;
  year1SetupUSD: number;
  year1StateFeeUSD?: number;
  year1StripeCreditUSD: number;
  year1Form5472CostUSD: number;
  year2RegisteredAgentUSD: number;
  year2StateAnnualFeeUSD: number;
  year2Form5472CostUSD: number;
  stripeBasePercentage: number;
  stripeBaseFixedUSD: number;
  stripeIntlCardSurchargePct: number;
  stripeFxConversionSurchargePct: number;
  stripeBillingPct: number;
  stripeTaxPct: number;
  treasuryPayoutFxPct: number;
  notes: string;
}

export const JURISDICTIONS = jurisdictionsData.jurisdictions as JurisdictionSpec[];
export const MOR_PROVIDERS = providersData.providers as MorProviderJson[];
export const US_ENTITY_STACKS = entityStacksData.stacks as UsEntityStackJson[];

export const BREAK_EVEN_CHECKPOINTS_USD = [
  1000, 2500, 5000, 7500, 10000, 15000, 20000, 30000, 50000, 75000, 100000,
];

export const EXTERNAL_AFFILIATE_SAAS_MONTHLY_USD = 49;
export const AFFILIATE_REFERRED_SHARE_ASSUMPTION = 0.25;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getJurisdiction(codeOrSlug: string): JurisdictionSpec {
  const norm = codeOrSlug.trim().toLowerCase();
  const found = JURISDICTIONS.find(
    (j) => j.code.toLowerCase() === norm || j.slug.toLowerCase() === norm,
  );
  return found ?? JURISDICTIONS[0];
}

/**
 * Estimates annual external global tax compliance cost (EU VAT OSS, UK VAT, state sales tax software/filings)
 * ONLY when operating as a direct merchant without an MoR.
 */
export function estimateSelfManagedAnnualTaxComplianceUSD(monthlyRevenueUSD: number): number {
  if (monthlyRevenueUSD < 5000) return 0;
  if (monthlyRevenueUSD <= 25000) return 600;
  return 1800;
}

function evaluateMorOrProcessor(
  provider: MorProviderJson,
  input: BillingScenarioInput,
  jurisdiction: JurisdictionSpec,
): BillingRouteEvaluation {
  const mrr = Math.max(100, input.monthlyRevenueUSD);
  const aov = Math.max(1, input.averageOrderValueUSD);
  const txCount = mrr / aov;
  const intlShare = Math.min(1, Math.max(0, input.internationalSharePct / 100));
  const subShare = Math.min(1, Math.max(0, input.subscriptionSharePct / 100));
  const refundRate = Math.min(0.25, Math.max(0, input.refundRatePct / 100));
  const isLocalPayout = input.payoutCurrencyMode === 'local' && jurisdiction.currency !== 'USD';

  // Pick optimal sub-tier if provider has tiered schedule (Polar.sh May 2026)
  let basePct = provider.basePercentage;
  let baseFixed = provider.baseFixedUSD;
  let monthlySubFee = provider.monthlyPlatformFeeUSD;
  let selectedSubTier: string | undefined;

  if (provider.tiers && provider.tiers.length > 0) {
    let bestTier = provider.tiers[0];
    let bestTierCost = Number.POSITIVE_INFINITY;
    for (const tier of provider.tiers) {
      const tierCost = tier.monthlyFeeUSD + mrr * tier.percentage + txCount * tier.fixedUSD;
      if (tierCost < bestTierCost) {
        bestTierCost = tierCost;
        bestTier = tier;
      }
    }
    basePct = bestTier.percentage;
    baseFixed = bestTier.fixedUSD;
    monthlySubFee = bestTier.monthlyFeeUSD;
    selectedSubTier = bestTier.name;
  }

  const platformBaseFeeUSD = monthlySubFee + mrr * basePct;
  const fixedTransactionDragUSD = txCount * baseFixed;
  const internationalCardSurchargeUSD = mrr * intlShare * provider.internationalCardSurchargePct;
  // Cross-currency conversion applies roughly on international non-USD card slice for direct Stripe
  const fxSurchargeUSD = mrr * intlShare * 0.55 * provider.currencyConversionSurchargePct;
  const subscriptionBillingFeeUSD = mrr * subShare * provider.subscriptionBillingSurchargePct;
  const taxToolFeeUSD = mrr * provider.taxCalculationSurchargePct;

  const grossProcessingFees =
    platformBaseFeeUSD +
    fixedTransactionDragUSD +
    internationalCardSurchargeUSD +
    fxSurchargeUSD +
    subscriptionBillingFeeUSD +
    taxToolFeeUSD;

  // Refund drag: non-refundable original processing fee + optional flat refund fee (e.g., Dodo $1)
  const refundableBase =
    provider.refundFeePolicy === 'retains_fixed'
      ? fixedTransactionDragUSD
      : mrr * basePct + fixedTransactionDragUSD;
  const refundRetentionLossUSD =
    refundableBase * refundRate + txCount * refundRate * (provider.refundExtraFlatFeeUSD ?? 0);

  const prePayoutNet = Math.max(0, mrr - grossProcessingFees - refundRetentionLossUSD);

  // Payout rail & FX loss
  const payoutVariableAndPassThrough =
    prePayoutNet > 0
      ? provider.payoutMonthlyActiveFeeUSD +
        provider.payoutFixedUSD +
        prePayoutNet * provider.payoutVariablePct
      : 0;
  const payoutFxLossUSD =
    payoutVariableAndPassThrough + (isLocalPayout ? prePayoutNet * provider.payoutFxMarkupPct : 0);

  const selfManagedTaxAnnual =
    !provider.globalTaxHandled && input.includeSelfManagedTaxComplianceCost
      ? estimateSelfManagedAnnualTaxComplianceUSD(mrr)
      : 0;
  const selfManagedTaxMonthly = selfManagedTaxAnnual / 12;
  const affiliateSoftwareMonthlyUSD = input.includeAffiliateSoftwareCost
    ? !provider.supportsBuiltInAffiliates
      ? EXTERNAL_AFFILIATE_SAAS_MONTHLY_USD
      : provider.builtInAffiliateExtraPct
        ? mrr * AFFILIATE_REFERRED_SHARE_ASSUMPTION * provider.builtInAffiliateExtraPct
        : 0
    : 0;

  const monthlyFeeTotalUSD =
    grossProcessingFees +
    refundRetentionLossUSD +
    payoutFxLossUSD +
    selfManagedTaxMonthly +
    affiliateSoftwareMonthlyUSD;

  // Lemon Squeezy migrants get a promotional 1.5% MoR fee (2.0% Yr-1 discount) on Stripe Managed Payments
  let promoDiscount24mUSD = 0;
  if (provider.id === 'stripe_managed' && Boolean(input.applyLsMigrationPromo)) {
    promoDiscount24mUSD = mrr * 0.02 * 12;
    selectedSubTier = 'LS Promo Yr1 (4.4%→6.4%)';
  }

  const year1TotalCostUSD = Math.max(0, monthlyFeeTotalUSD * 12 - promoDiscount24mUSD);
  const year2TotalCostUSD = monthlyFeeTotalUSD * 12;
  const total24mCostUSD = year1TotalCostUSD + year2TotalCostUSD;
  const gross24m = mrr * 24;

  // Country eligibility & founder requirement filters
  let eligible = true;
  let ineligibleReason: string | undefined;
  if (provider.id === 'stripe_direct' && !jurisdiction.stripeDirectSupported) {
    eligible = false;
    ineligibleReason = `Stripe Direct is not natively supported in ${jurisdiction.name}; requires a US LLC stack or MoR.`;
  } else if (provider.id === 'stripe_managed' && !jurisdiction.stripeManagedSupported) {
    eligible = false;
    ineligibleReason = `Stripe Managed Payments excludes ${jurisdiction.name} (restricted country list).`;
  } else if (input.establishedVendorsOnly && !provider.established) {
    eligible = false;
    ineligibleReason =
      'Filtered: Early-stage MoR excluded when "Established Vendors Only" is enabled.';
  } else if (input.requirePayPalSubscriptions && !provider.supportsPayPalSubscriptions) {
    eligible = false;
    ineligibleReason =
      'Filtered: Does not support recurring PayPal subscriptions (existing PayPal subscribers churn on migration).';
  } else if (input.requireLicenseKeys && !provider.supportsLicenseKeys) {
    eligible = false;
    ineligibleReason =
      'Filtered: No native software license key generation or validation API.';
  }

  return {
    id: provider.id,
    vendorId: provider.vendorId,
    name: provider.name,
    shortName: provider.shortName,
    category: provider.modelType,
    status: provider.status,
    established: provider.established,
    eligible,
    ineligibleReason,
    globalTaxHandled: provider.globalTaxHandled,
    supportsPayPalSubscriptions: provider.supportsPayPalSubscriptions,
    supportsLicenseKeys: provider.supportsLicenseKeys,
    supportsBuiltInAffiliates: provider.supportsBuiltInAffiliates,
    selectedSubTier,
    monthlyTxCount: round2(txCount),
    monthlyFeeTotalUSD: round2(monthlyFeeTotalUSD),
    year1TotalCostUSD: round2(year1TotalCostUSD),
    year2TotalCostUSD: round2(year2TotalCostUSD),
    total24mCostUSD: round2(total24mCostUSD),
    year1NetTakeHomeUSD: round2(mrr * 12 - year1TotalCostUSD),
    year2NetTakeHomeUSD: round2(mrr * 12 - year2TotalCostUSD),
    netTakeHome24mUSD: round2(gross24m - total24mCostUSD),
    effectiveTakeRate24mPct: round2((total24mCostUSD / gross24m) * 100),
    breakdown: {
      platformBaseFeeUSD: round2(platformBaseFeeUSD),
      fixedTransactionDragUSD: round2(fixedTransactionDragUSD),
      internationalCardSurchargeUSD: round2(internationalCardSurchargeUSD + fxSurchargeUSD),
      subscriptionBillingFeeUSD: round2(subscriptionBillingFeeUSD),
      taxToolFeeUSD: round2(taxToolFeeUSD),
      payoutFxLossUSD: round2(payoutFxLossUSD),
      refundRetentionLossUSD: round2(refundRetentionLossUSD),
      selfManagedTaxComplianceMonthlyUSD: round2(selfManagedTaxMonthly),
      affiliateSoftwareMonthlyUSD: round2(affiliateSoftwareMonthlyUSD),
      entityFormationOrRenewal24mUSD: 0,
      atlasCreditsApplied24mUSD: 0,
      promoDiscount24mUSD: round2(promoDiscount24mUSD),
    },
    notes: provider.notes,
  };
}

function evaluateUsEntityStack(
  stack: UsEntityStackJson,
  input: BillingScenarioInput,
  jurisdiction: JurisdictionSpec,
): BillingRouteEvaluation {
  const mrr = Math.max(100, input.monthlyRevenueUSD);
  const aov = Math.max(1, input.averageOrderValueUSD);
  const txCount = mrr / aov;
  const intlShare = Math.min(1, Math.max(0, input.internationalSharePct / 100));
  const subShare = Math.min(1, Math.max(0, input.subscriptionSharePct / 100));
  const refundRate = Math.min(0.25, Math.max(0, input.refundRatePct / 100));
  const isLocalPayout = input.payoutCurrencyMode === 'local' && jurisdiction.currency !== 'USD';

  const platformBaseFeeUSD = mrr * stack.stripeBasePercentage;
  const fixedTransactionDragUSD = txCount * stack.stripeBaseFixedUSD;
  const internationalCardSurchargeUSD = mrr * intlShare * stack.stripeIntlCardSurchargePct;
  const fxSurchargeUSD = mrr * intlShare * 0.45 * stack.stripeFxConversionSurchargePct;
  const subscriptionBillingFeeUSD = mrr * subShare * stack.stripeBillingPct;
  const taxToolFeeUSD = mrr * stack.stripeTaxPct;

  const monthlyStripeFees =
    platformBaseFeeUSD +
    fixedTransactionDragUSD +
    internationalCardSurchargeUSD +
    fxSurchargeUSD +
    subscriptionBillingFeeUSD +
    taxToolFeeUSD;

  const refundRetentionLossUSD = (platformBaseFeeUSD + fixedTransactionDragUSD) * refundRate;
  const prePayoutNet = Math.max(0, mrr - monthlyStripeFees - refundRetentionLossUSD);
  const payoutFxLossUSD = isLocalPayout ? prePayoutNet * stack.treasuryPayoutFxPct : 0;

  const selfManagedTaxAnnual = input.includeSelfManagedTaxComplianceCost
    ? estimateSelfManagedAnnualTaxComplianceUSD(mrr)
    : 0;
  const selfManagedTaxMonthly = selfManagedTaxAnnual / 12;
  const affiliateSoftwareMonthlyUSD = input.includeAffiliateSoftwareCost
    ? EXTERNAL_AFFILIATE_SAAS_MONTHLY_USD
    : 0;

  const monthlyOperationalFees =
    monthlyStripeFees +
    refundRetentionLossUSD +
    payoutFxLossUSD +
    selfManagedTaxMonthly +
    affiliateSoftwareMonthlyUSD;

  // US domestic founders don't pay foreign-owned Form 5472
  const isForeignFounder = jurisdiction.code !== 'US';
  const yr1Form5472 = isForeignFounder ? stack.year1Form5472CostUSD : 0;
  const yr2Form5472 = isForeignFounder ? stack.year2Form5472CostUSD : 0;

  const year1EntityCost = stack.year1SetupUSD + (stack.year1StateFeeUSD ?? 0) + yr1Form5472;
  const year2EntityCost =
    stack.year2RegisteredAgentUSD + stack.year2StateAnnualFeeUSD + yr2Form5472;

  const rawYear1StripeFees = monthlyStripeFees * 12;
  const atlasCreditsApplied = Math.min(rawYear1StripeFees, stack.year1StripeCreditUSD);

  const year1TotalCostUSD = Math.max(
    0,
    monthlyOperationalFees * 12 + year1EntityCost - atlasCreditsApplied,
  );
  const year2TotalCostUSD = monthlyOperationalFees * 12 + year2EntityCost;
  const total24mCostUSD = year1TotalCostUSD + year2TotalCostUSD;
  const gross24m = mrr * 24;

  // Banking availability note for Airwallex vs Mercury
  let bankingAdjustedName = stack.name;
  if (stack.bankingVendorId === 'airwallex' && !jurisdiction.airwallexSupported) {
    bankingAdjustedName = stack.name.replace('Airwallex', 'Mercury/Wise');
  }

  let eligible = jurisdiction.usLlcViaFormationSupported;
  let ineligibleReason: string | undefined;
  if (!eligible) {
    ineligibleReason = `US LLC formation path unavailable for ${jurisdiction.name}.`;
  } else if (input.requirePayPalSubscriptions) {
    eligible = false;
    ineligibleReason =
      'Filtered: Standard Stripe + US LLC stack does not migrate Lemon Squeezy PayPal subscriptions natively.';
  } else if (input.requireLicenseKeys) {
    eligible = false;
    ineligibleReason =
      'Filtered: Requires separate third-party license key provider (not native to Stripe Direct).';
  }

  return {
    id: stack.id,
    vendorId: stack.vendorId,
    bankingVendorId: stack.bankingVendorId,
    name: bankingAdjustedName,
    shortName: stack.shortName,
    category: 'us_entity_stack',
    status: 'active',
    established: true,
    eligible,
    ineligibleReason,
    globalTaxHandled: false,
    supportsPayPalSubscriptions: false,
    supportsLicenseKeys: false,
    supportsBuiltInAffiliates: false,
    monthlyTxCount: round2(txCount),
    monthlyFeeTotalUSD: round2(monthlyOperationalFees + year2EntityCost / 12),
    year1TotalCostUSD: round2(year1TotalCostUSD),
    year2TotalCostUSD: round2(year2TotalCostUSD),
    total24mCostUSD: round2(total24mCostUSD),
    year1NetTakeHomeUSD: round2(mrr * 12 - year1TotalCostUSD),
    year2NetTakeHomeUSD: round2(mrr * 12 - year2TotalCostUSD),
    netTakeHome24mUSD: round2(gross24m - total24mCostUSD),
    effectiveTakeRate24mPct: round2((total24mCostUSD / gross24m) * 100),
    breakdown: {
      platformBaseFeeUSD: round2(platformBaseFeeUSD),
      fixedTransactionDragUSD: round2(fixedTransactionDragUSD),
      internationalCardSurchargeUSD: round2(internationalCardSurchargeUSD + fxSurchargeUSD),
      subscriptionBillingFeeUSD: round2(subscriptionBillingFeeUSD),
      taxToolFeeUSD: round2(taxToolFeeUSD),
      payoutFxLossUSD: round2(payoutFxLossUSD),
      refundRetentionLossUSD: round2(refundRetentionLossUSD),
      selfManagedTaxComplianceMonthlyUSD: round2(selfManagedTaxMonthly),
      affiliateSoftwareMonthlyUSD: round2(affiliateSoftwareMonthlyUSD),
      entityFormationOrRenewal24mUSD: round2(year1EntityCost + year2EntityCost),
      atlasCreditsApplied24mUSD: round2(atlasCreditsApplied),
      promoDiscount24mUSD: 0,
    },
    notes: stack.notes,
  };
}

export function evaluateBillingScenario(input: BillingScenarioInput): BillingRouterSummary {
  const jurisdiction = getJurisdiction(input.countryCode);

  const morEvaluations = MOR_PROVIDERS.map((p) =>
    evaluateMorOrProcessor(p, input, jurisdiction),
  );
  const entityEvaluations = US_ENTITY_STACKS.map((s) =>
    evaluateUsEntityStack(s, input, jurisdiction),
  );

  const evaluations = [...morEvaluations, ...entityEvaluations].sort((a, b) => {
    // Active & eligible routes sorted by lowest 24-month total cost first
    const scoreA =
      a.eligible && a.status === 'active'
        ? a.total24mCostUSD
        : Number.POSITIVE_INFINITY;
    const scoreB =
      b.eligible && b.status === 'active'
        ? b.total24mCostUSD
        : Number.POSITIVE_INFINITY;
    return scoreA - scoreB;
  });

  const activeEligible = evaluations.filter((e) => e.eligible && e.status === 'active');
  const winner = activeEligible[0] ?? evaluations[0];
  const runnerUp = activeEligible[1] ?? null;

  const eligibleMors = activeEligible.filter((e) => e.category === 'mor');
  const bestMor = eligibleMors[0] ?? winner;

  const eligibleEntities = activeEligible.filter((e) => e.category === 'us_entity_stack');
  const bestUsEntityStack = eligibleEntities[0] ?? entityEvaluations[0];

  const legacyLemonSqueezy =
    evaluations.find((e) => e.id === 'lemon_squeezy_legacy') ?? morEvaluations[0];

  // Compute 24-month break-even curve across standard MRR checkpoints
  const breakEvenCurve: BreakEvenCurvePoint[] = BREAK_EVEN_CHECKPOINTS_USD.map((checkpointMrr) => {
    const pointInput: BillingScenarioInput = { ...input, monthlyRevenueUSD: checkpointMrr };
    const pointMors = MOR_PROVIDERS.filter((p) => p.modelType === 'mor' && p.status === 'active')
      .map((p) => evaluateMorOrProcessor(p, pointInput, jurisdiction))
      .filter((e) => e.eligible)
      .sort((a, b) => a.total24mCostUSD - b.total24mCostUSD);

    const pointEntitiesAll = US_ENTITY_STACKS.map((s) =>
      evaluateUsEntityStack(s, pointInput, jurisdiction),
    );
    const pointEntities = pointEntitiesAll
      .filter((e) => e.eligible)
      .sort((a, b) => a.total24mCostUSD - b.total24mCostUSD);

    const pointLs = evaluateMorOrProcessor(
      MOR_PROVIDERS.find((p) => p.id === 'lemon_squeezy_legacy')!,
      pointInput,
      jurisdiction,
    );

    const topMor = pointMors[0] ?? pointLs;
    const topEnt =
      pointEntities[0] ??
      [...pointEntitiesAll].sort((a, b) => a.total24mCostUSD - b.total24mCostUSD)[0];

    return {
      mrrUSD: checkpointMrr,
      bestMorId: topMor.id,
      bestMorName: topMor.shortName,
      bestMorTakeRate24mPct: topMor.effectiveTakeRate24mPct,
      bestMor24mCostUSD: topMor.total24mCostUSD,
      bestEntityId: topEnt.id,
      bestEntityName: topEnt.shortName,
      bestEntityTakeRate24mPct: topEnt.effectiveTakeRate24mPct,
      bestEntity24mCostUSD: topEnt.total24mCostUSD,
      legacyLsTakeRate24mPct: pointLs.effectiveTakeRate24mPct,
      entitySaves24mUSD:
        pointEntities.length > 0 && pointMors.length > 0
          ? round2(topMor.total24mCostUSD - topEnt.total24mCostUSD)
          : -999999,
    };
  });

  // Estimate crossover MRR where best US Entity stack beats best MoR (excluding Atlas year-1 distortion check: verify sustained or Year-1)
  const crossoverPoint =
    eligibleEntities.length > 0
      ? breakEvenCurve.find((pt) => pt.entitySaves24mUSD > 0)
      : undefined;
  const entityBreakEvenMrrUSD = crossoverPoint ? crossoverPoint.mrrUSD : null;

  const annualSavingsVsLemonSqueezyUSD = round2(
    (legacyLemonSqueezy.total24mCostUSD - winner.total24mCostUSD) / 2,
  );
  const morVsEntity24mDeltaUSD = round2(
    bestUsEntityStack.total24mCostUSD - bestMor.total24mCostUSD,
  );
  const isLocalPayoutMode = input.payoutCurrencyMode === 'local' && jurisdiction.currency !== 'USD';
  const usdTreasurySavings24mUSD = isLocalPayoutMode
    ? Math.max(
        0,
        round2(winner.breakdown.payoutFxLossUSD * 24 - input.monthlyRevenueUSD * 24 * 0.003),
      )
    : 0;

  return {
    input,
    jurisdictionName: jurisdiction.name,
    localCurrency: jurisdiction.currency,
    evaluations,
    activeEligible,
    winner,
    runnerUp,
    bestMor,
    bestUsEntityStack,
    legacyLemonSqueezy,
    breakEvenCurve,
    entityBreakEvenMrrUSD,
    annualSavingsVsLemonSqueezyUSD,
    morVsEntity24mDeltaUSD,
    usdTreasurySavings24mUSD,
  };
}
