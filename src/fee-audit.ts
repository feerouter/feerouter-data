import type { BillingRouteEvaluation, BreakEvenCurvePoint } from './types';

export interface AuditLedgerRow {
  label: string;
  monthlyUSD?: number;
  total24mUSD: number;
  isCredit?: boolean;
}

export function buildFeeAuditRows(ev: BillingRouteEvaluation): AuditLedgerRow[] {
  const b = ev.breakdown;
  const rows: AuditLedgerRow[] = [];

  const pushMonthly = (label: string, monthlyUSD: number) => {
    if (monthlyUSD <= 0.005) return;
    rows.push({
      label,
      monthlyUSD,
      total24mUSD: Math.round(monthlyUSD * 24),
    });
  };

  pushMonthly('Platform Base & Tier Fee', b.platformBaseFeeUSD);
  pushMonthly('Fixed Per-Tx Cent Drag', b.fixedTransactionDragUSD);
  pushMonthly('Non-US Card & Cross-FX', b.internationalCardSurchargeUSD);
  pushMonthly('Subscription Billing Fee', b.subscriptionBillingFeeUSD);
  pushMonthly('Automated Tax Engine Fee', b.taxToolFeeUSD);
  pushMonthly('Payout Rail & Local FX Spread', b.payoutFxLossUSD);
  pushMonthly('Non-Refundable Refund Drag', b.refundRetentionLossUSD);
  pushMonthly('Self-Managed VAT Compliance', b.selfManagedTaxComplianceMonthlyUSD);
  pushMonthly('Affiliate Program Cost (SaaS / +2% Split)', b.affiliateSoftwareMonthlyUSD);

  if (b.entityFormationOrRenewal24mUSD > 0) {
    rows.push({
      label: 'US LLC Setup, State Tax & Form 5472',
      total24mUSD: Math.round(b.entityFormationOrRenewal24mUSD),
    });
  }

  if (b.atlasCreditsApplied24mUSD > 0) {
    rows.push({
      label: 'Year-1 Stripe Fee Credits Applied',
      total24mUSD: -Math.round(b.atlasCreditsApplied24mUSD),
      isCredit: true,
    });
  }

  if (b.promoDiscount24mUSD > 0) {
    rows.push({
      label: 'LS Migration Yr-1 Promo (-2.0% MoR)',
      total24mUSD: -Math.round(b.promoDiscount24mUSD),
      isCredit: true,
    });
  }

  return rows;
}

export interface ChartGeometry {
  w: number;
  h: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
  minY: number;
  maxY: number;
  yTicks: Array<{ val: number; y: number }>;
  xCoords: number[];
  morPoints: string;
  entityPoints: string;
  lsPoints: string;
  currentMrrX: number | null;
  currentMrrLabel: string;
}

export function computeChartGeometry(
  curve: BreakEvenCurvePoint[],
  currentMrrUSD: number,
): ChartGeometry {
  const w = 760;
  const h = 270;
  const padL = 54;
  const padR = 24;
  const padT = 26;
  const padB = 36;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const rates = curve.flatMap((c) => [
    c.bestMorTakeRate24mPct,
    c.bestEntityTakeRate24mPct,
    c.legacyLsTakeRate24mPct,
  ]);
  const minY = Math.max(0, Math.floor(Math.min(...rates) - 0.5));
  const maxY = Math.ceil(Math.max(...rates) + 0.5);
  const spanY = Math.max(1, maxY - minY);

  const toX = (idx: number) => padL + (idx / Math.max(1, curve.length - 1)) * plotW;
  const toY = (val: number) => padT + ((maxY - val) / spanY) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
    const val = minY + (1 - frac) * spanY;
    return { val, y: toY(val) };
  });

  const xCoords = curve.map((_, i) => toX(i));
  const morPoints = curve
    .map((c, i) => `${toX(i).toFixed(1)},${toY(c.bestMorTakeRate24mPct).toFixed(1)}`)
    .join(' ');
  const entityPoints = curve
    .map((c, i) => `${toX(i).toFixed(1)},${toY(c.bestEntityTakeRate24mPct).toFixed(1)}`)
    .join(' ');
  const lsPoints = curve
    .map((c, i) => `${toX(i).toFixed(1)},${toY(c.legacyLsTakeRate24mPct).toFixed(1)}`)
    .join(' ');

  // Interpolate X position for current MRR marker along piecewise checkpoint scale
  let currentMrrX: number | null = null;
  if (curve.length >= 2) {
    const clamped = Math.min(
      curve[curve.length - 1].mrrUSD,
      Math.max(curve[0].mrrUSD, currentMrrUSD),
    );
    for (let i = 0; i < curve.length - 1; i++) {
      const a = curve[i].mrrUSD;
      const b = curve[i + 1].mrrUSD;
      if (clamped >= a && clamped <= b) {
        const ratio = (clamped - a) / Math.max(1, b - a);
        currentMrrX = toX(i) + ratio * (toX(i + 1) - toX(i));
        break;
      }
    }
  }

  const currentMrrLabel =
    currentMrrUSD >= 1000 ? `Your MRR ($${Math.round(currentMrrUSD / 1000)}k)` : `Your MRR ($${currentMrrUSD})`;

  return {
    w,
    h,
    padL,
    padR,
    padT,
    padB,
    minY,
    maxY,
    yTicks,
    xCoords,
    morPoints,
    entityPoints,
    lsPoints,
    currentMrrX,
    currentMrrLabel,
  };
}
