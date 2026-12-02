export type PayoutCurrencyMode = 'usd' | 'local';

export interface BillingScenarioInput {
  countryCode: string;
  monthlyRevenueUSD: number;
  averageOrderValueUSD: number;
  internationalSharePct: number; // 0-100
  subscriptionSharePct: number; // 0-100
  refundRatePct: number; // 0-100
  payoutCurrencyMode: PayoutCurrencyMode;
  includeSelfManagedTaxComplianceCost: boolean;
  applyLsMigrationPromo?: boolean;
  requirePayPalSubscriptions?: boolean;
  requireLicenseKeys?: boolean;
  includeAffiliateSoftwareCost?: boolean;
  establishedVendorsOnly?: boolean;
}

export interface FeeBreakdown {
  platformBaseFeeUSD: number; // monthly variable + tier monthly fee
  fixedTransactionDragUSD: number; // monthly fixed cents per tx
  internationalCardSurchargeUSD: number;
  subscriptionBillingFeeUSD: number;
  taxToolFeeUSD: number;
  payoutFxLossUSD: number;
  refundRetentionLossUSD: number;
  selfManagedTaxComplianceMonthlyUSD: number;
  affiliateSoftwareMonthlyUSD: number;
  entityFormationOrRenewal24mUSD: number;
  atlasCreditsApplied24mUSD: number;
  promoDiscount24mUSD: number;
}

export interface BillingRouteEvaluation {
  id: string;
  vendorId: string;
  bankingVendorId?: string;
  name: string;
  shortName: string;
  category: 'mor' | 'processor' | 'us_entity_stack';
  status: 'active' | 'deprecated';
  established: boolean;
  eligible: boolean;
  ineligibleReason?: string;
  globalTaxHandled: boolean;
  supportsPayPalSubscriptions: boolean;
  supportsLicenseKeys: boolean;
  supportsBuiltInAffiliates: boolean;
  selectedSubTier?: string; // e.g., Polar Pro / Growth / Scale
  monthlyTxCount: number;
  monthlyFeeTotalUSD: number; // steady-state monthly operational fees (excluding entity Yr1/Yr2 lump sum)
  year1TotalCostUSD: number;
  year2TotalCostUSD: number;
  total24mCostUSD: number;
  year1NetTakeHomeUSD: number;
  year2NetTakeHomeUSD: number;
  netTakeHome24mUSD: number;
  effectiveTakeRate24mPct: number; // total 24m cost / 24m gross revenue
  breakdown: FeeBreakdown;
  notes: string;
}

export interface BreakEvenCurvePoint {
  mrrUSD: number;
  bestMorId: string;
  bestMorName: string;
  bestMorTakeRate24mPct: number;
  bestMor24mCostUSD: number;
  bestEntityId: string;
  bestEntityName: string;
  bestEntityTakeRate24mPct: number;
  bestEntity24mCostUSD: number;
  legacyLsTakeRate24mPct: number;
  entitySaves24mUSD: number; // positive when US LLC + Stripe beats best eligible MoR
}

export interface BillingRouterSummary {
  input: BillingScenarioInput;
  jurisdictionName: string;
  localCurrency: string;
  evaluations: BillingRouteEvaluation[];
  activeEligible: BillingRouteEvaluation[];
  winner: BillingRouteEvaluation;
  runnerUp: BillingRouteEvaluation | null;
  bestMor: BillingRouteEvaluation;
  bestUsEntityStack: BillingRouteEvaluation;
  legacyLemonSqueezy: BillingRouteEvaluation;
  breakEvenCurve: BreakEvenCurvePoint[];
  entityBreakEvenMrrUSD: number | null; // lowest MRR where US Entity beats Best MoR on 24m TCO
  annualSavingsVsLemonSqueezyUSD: number;
  morVsEntity24mDeltaUSD: number; // positive if Best MoR wins over 24m, negative if US LLC wins
  usdTreasurySavings24mUSD: number; // estimated 24m FX spread saved by settling in USD via Airwallex/Wise
}

export interface JurisdictionSpec {
  code: string;
  slug: string;
  name: string;
  currency: string;
  stripeDirectSupported: boolean;
  stripeManagedSupported: boolean;
  morSupported: boolean;
  usLlcViaFormationSupported: boolean;
  airwallexSupported: boolean;
  wiseBusinessSupported: boolean;
  taxNote: string;
}

export interface TreasuryInput {
  monthlyConversionUSD: number;
  majorCurrencySharePct: number; // 0-100
  monthlyLocalTransfers: number;
  monthlySwiftWires: number;
  hasUsEntity: boolean;
}

export interface TreasuryEvaluation {
  id: string;
  vendorId: string;
  name: string;
  shortName: string;
  eligible: boolean;
  ineligibleReason?: string;
  monthlyPlatformFeeUSD: number;
  monthlyFxSpreadCostUSD: number;
  monthlyTransferFeesUSD: number;
  totalMonthlyCostUSD: number;
  total12mCostUSD: number;
  year1AllInCostUSD: number; // includes one-time setup fee
  effectiveCostPct: number;
  savingsVsSwift12mUSD: number;
  notes: string;
}

export interface HiringInput {
  contractorCount: number;
  eorEmployeeCount: number;
  avgMonthlyPayrollPerPersonUSD: number;
  fxMixPct: number; // % of payroll paid in non-USD
  billingCadence: 'monthly' | 'annual';
  requiresLegalEmploymentIndemnity: boolean;
}

export interface HiringEvaluation {
  id: string;
  vendorId: string;
  name: string;
  shortName: string;
  eligible: boolean;
  ineligibleReason?: string;
  monthlyPlatformAndSeatFeeUSD: number;
  monthlyFxCostUSD: number;
  totalMonthlyFeeCostUSD: number; // fees + FX excluding base salaries
  total12mFeeCostUSD: number;
  includesLegalIndemnity: boolean;
  notes: string;
}

export interface VendorRecord {
  id: string;
  name: string;
  category: string;
  officialUrl: string;
  pricingUrl: string;
  expectedTokens: string[];
  lastVerifiedAt: string;
}
