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
}

export interface FeeBreakdown {
  platformBaseFeeUSD: number;
  fixedTransactionDragUSD: number;
  internationalCardSurchargeUSD: number;
  subscriptionBillingFeeUSD: number;
  taxToolFeeUSD: number;
  payoutFxLossUSD: number;
  refundRetentionLossUSD: number;
  selfManagedTaxComplianceMonthlyUSD: number;
  entityFormationOrRenewal24mUSD: number;
  atlasCreditsApplied24mUSD: number;
}

export interface BillingRouteEvaluation {
  id: string;
  vendorId: string;
  bankingVendorId?: string;
  name: string;
  shortName: string;
  category: 'mor' | 'processor' | 'us_entity_stack';
  status: 'active' | 'deprecated';
  eligible: boolean;
  ineligibleReason?: string;
  globalTaxHandled: boolean;
  selectedSubTier?: string;
  monthlyTxCount: number;
  monthlyFeeTotalUSD: number;
  year1TotalCostUSD: number;
  year2TotalCostUSD: number;
  total24mCostUSD: number;
  year1NetTakeHomeUSD: number;
  year2NetTakeHomeUSD: number;
  netTakeHome24mUSD: number;
  effectiveTakeRate24mPct: number;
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
  entitySaves24mUSD: number;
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
  entityBreakEvenMrrUSD: number | null;
  annualSavingsVsLemonSqueezyUSD: number;
  morVsEntity24mDeltaUSD: number;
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
  majorCurrencySharePct: number;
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
  year1AllInCostUSD: number;
  effectiveCostPct: number;
  savingsVsSwift12mUSD: number;
  notes: string;
}

export interface HiringInput {
  contractorCount: number;
  eorEmployeeCount: number;
  avgMonthlyPayrollPerPersonUSD: number;
  fxMixPct: number;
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
  totalMonthlyFeeCostUSD: number;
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
