import hiringData from '../data/global_hiring_eor.json';
import type { HiringEvaluation, HiringInput } from './types';

interface HiringJson {
  id: string;
  vendorId: string;
  name: string;
  shortName: string;
  platformBaseMonthlyUSD: number;
  coreHrisPerSeatMonthlyUSD?: number;
  contractorPerSeatMonthlyUSD: number;
  eorPerSeatMonthlyUSD: number | null;
  eorMonthlyBillingUSD?: number;
  fxConversionPct: number;
  includesLegalIndemnity: boolean;
  notes: string;
}

export const HIRING_PROVIDERS = hiringData.providers as HiringJson[];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function evaluateHiringScenario(input: HiringInput): HiringEvaluation[] {
  const contractors = Math.max(0, input.contractorCount);
  const eors = Math.max(0, input.eorEmployeeCount);
  const totalHeadcount = contractors + eors;
  const totalPayrollUSD = totalHeadcount * Math.max(0, input.avgMonthlyPayrollPerPersonUSD);
  const fxShare = Math.min(1, Math.max(0, input.fxMixPct / 100));

  return HIRING_PROVIDERS.map((p) => {
    let eligible = true;
    let ineligibleReason: string | undefined;

    if (eors > 0 && p.eorPerSeatMonthlyUSD === null) {
      eligible = false;
      ineligibleReason = 'Batch payout rails do not support Employer of Record (EOR) statutory employees.';
    } else if (input.requiresLegalEmploymentIndemnity && !p.includesLegalIndemnity) {
      eligible = false;
      ineligibleReason = 'Excludes statutory contracts, local tax withholding, and misclassification indemnity.';
    }

    const eorSeatRate =
      p.eorPerSeatMonthlyUSD === null
        ? 0
        : input.billingCadence === 'monthly' && p.eorMonthlyBillingUSD
          ? p.eorMonthlyBillingUSD
          : p.eorPerSeatMonthlyUSD;

    const coreHrisCost = (p.coreHrisPerSeatMonthlyUSD ?? 0) * totalHeadcount;
    const basePlatform = totalHeadcount > 0 ? p.platformBaseMonthlyUSD : 0;
    const monthlyPlatformAndSeatFeeUSD =
      basePlatform +
      coreHrisCost +
      contractors * p.contractorPerSeatMonthlyUSD +
      eors * eorSeatRate;

    const monthlyFxCostUSD = totalPayrollUSD * fxShare * p.fxConversionPct;
    const totalMonthlyFeeCostUSD = monthlyPlatformAndSeatFeeUSD + monthlyFxCostUSD;

    return {
      id: p.id,
      vendorId: p.vendorId,
      name: p.name,
      shortName: p.shortName,
      eligible,
      ineligibleReason,
      monthlyPlatformAndSeatFeeUSD: round2(monthlyPlatformAndSeatFeeUSD),
      monthlyFxCostUSD: round2(monthlyFxCostUSD),
      totalMonthlyFeeCostUSD: round2(totalMonthlyFeeCostUSD),
      total12mFeeCostUSD: round2(totalMonthlyFeeCostUSD * 12),
      includesLegalIndemnity: p.includesLegalIndemnity,
      notes: p.notes,
    };
  }).sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return a.total12mFeeCostUSD - b.total12mFeeCostUSD;
  });
}
