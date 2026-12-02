import treasuryData from '../data/treasury_banking.json';
import type { TreasuryEvaluation, TreasuryInput } from './types';

interface TreasuryJson {
  id: string;
  vendorId: string;
  name: string;
  shortName: string;
  monthlyFeeUSD: number;
  setupFeeUSD: number;
  fxMajorSpreadPct: number;
  fxMinorSpreadPct: number;
  localRailPayoutFeeUSD: number;
  swiftOutgoingFeeUSD: number;
  requiresUsEntity: boolean;
  notes: string;
}

export const TREASURY_PROVIDERS = treasuryData.providers as TreasuryJson[];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function evaluateTreasuryScenario(input: TreasuryInput): TreasuryEvaluation[] {
  const volume = Math.max(0, input.monthlyConversionUSD);
  const majorShare = Math.min(1, Math.max(0, input.majorCurrencySharePct / 100));
  const minorShare = 1 - majorShare;
  const localTx = Math.max(0, input.monthlyLocalTransfers);
  const swiftTx = Math.max(0, input.monthlySwiftWires);

  const rawList = TREASURY_PROVIDERS.map((p) => {
    const eligible = !p.requiresUsEntity || input.hasUsEntity;
    const ineligibleReason = !eligible
      ? 'Requires a registered US LLC or C-Corp entity.'
      : undefined;

    const monthlyFxSpreadCostUSD =
      volume * (majorShare * p.fxMajorSpreadPct + minorShare * p.fxMinorSpreadPct);
    const monthlyTransferFeesUSD =
      localTx * p.localRailPayoutFeeUSD + swiftTx * p.swiftOutgoingFeeUSD;
    const totalMonthlyCostUSD =
      p.monthlyFeeUSD + monthlyFxSpreadCostUSD + monthlyTransferFeesUSD;
    const total12mCostUSD = totalMonthlyCostUSD * 12;
    const year1AllInCostUSD = total12mCostUSD + p.setupFeeUSD;
    const denominator = Math.max(1, volume);
    const effectiveCostPct = (totalMonthlyCostUSD / denominator) * 100;

    return {
      id: p.id,
      vendorId: p.vendorId,
      name: p.name,
      shortName: p.shortName,
      eligible,
      ineligibleReason,
      monthlyPlatformFeeUSD: round2(p.monthlyFeeUSD),
      monthlyFxSpreadCostUSD: round2(monthlyFxSpreadCostUSD),
      monthlyTransferFeesUSD: round2(monthlyTransferFeesUSD),
      totalMonthlyCostUSD: round2(totalMonthlyCostUSD),
      total12mCostUSD: round2(total12mCostUSD),
      year1AllInCostUSD: round2(year1AllInCostUSD),
      effectiveCostPct: round2(effectiveCostPct),
      savingsVsSwift12mUSD: 0,
      notes: p.notes,
    };
  });

  const swiftBaseline =
    rawList.find((x) => x.id === 'traditional_swift_bank') ?? rawList[rawList.length - 1];

  return rawList
    .map((item) => ({
      ...item,
      savingsVsSwift12mUSD: round2(swiftBaseline.year1AllInCostUSD - item.year1AllInCostUSD),
    }))
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      return a.year1AllInCostUSD - b.year1AllInCostUSD;
    });
}
