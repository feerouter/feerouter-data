# FeeRouter FinOps Data & 24-Month TCO Engine

Open, reproducible B2B SaaS financial infrastructure fee tables (`CC-BY-4.0`) paired with a deterministic TypeScript 24-month Total Cost of Ownership (TCO) engine (`MIT`).

> **Consumption Note:** This repository is intentionally marked `"private": true` in `package.json` and is **not** published on npmjs.org. Consume directly via GitHub source (`github.com/feerouter/feerouter-data`) or via the live static JSON & Markdown API endpoints at **[https://feerouter.com/open-data](https://feerouter.com/open-data)**.

- **Live Interactive TCO Router**: https://feerouter.com/
- **Lemon Squeezy Shutdown Migration Audit (Mar 31, 2027 Cutoff)**: https://feerouter.com/migrate/lemon-squeezy
- **20-Country Stripe & Tax Eligibility Directory**: https://feerouter.com/jurisdictions
- **Static JSON API & `llms.txt` Feed**: https://feerouter.com/open-data

## Why This Exists

Headline payment processing rate cards (`"2.9% + $0.30"` or `"5% + $0.50"`) routinely omit the structural fees that dominate real-world founder take-home:

1. **Hidden Processing Add-ons**: Non-US card surcharges (`+1.5%`), processor FX conversion (`+1.0%`), subscription billing add-ons (`+0.5%–0.7%`), and non-refundable refund fee retention.
2. **2026 US Entity Overhead & Tax Penalty Risk**:
   - **Delaware LLC vs. Wyoming LLC**: 2026 Delaware LLC Franchise Tax rose to **$400/yr** vs. Wyoming's **$62.25/yr** annual report/tax.
   - **Foreign-Owned Single-Member US LLC Compliance**: Mandatory **$450/yr** pro-forma Form 1120 + IRS **Form 5472** filing overhead (carries a **$25,000 penalty risk** if missed; automatically exempted for US founders).
3. **Lemon Squeezy Shutdown & Stripe Managed Payments Gaps**: Lemon Squeezy permanently stops processing on **March 31, 2027** (migration tooling opened **December 2, 2026**). Stripe Managed Payments restricts unsupported non-US countries and omits PayPal subscriptions, license keys, and built-in affiliates.
4. **Cross-Border Treasury FX & Global Hiring**: Airwallex / Wise Business / Mercury / Brex vs. SWIFT bank spreads, and Deel / Remote / Rippling / Oyster vs. batch contractor payout rails.

## Included Datasets (`data/`)

| Dataset File | Records | Coverage |
| :--- | :---: | :--- |
| `data/payment_mor_providers.json` | 9 | Paddle, Polar.sh (4 auto-selected tiers), Creem.io, Dodo Payments, FastSpring, Stripe Direct, Stripe Managed Payments, Legacy Lemon Squeezy (deprecated), Gumroad |
| `data/us_entity_stacks.json` | 4 | Firstbase Wyoming + Airwallex, Stripe Atlas Delaware (w/ up to $2,500 Yr-1 Stripe credits), doola Starter Wyoming, doola Total Compliance (DE) |
| `data/founder_jurisdictions.json` | 20 | Jurisdiction eligibility flags (`stripeDirectSupported`, `stripeManagedSupported`, MoR, US LLC, Airwallex, Wise) across US, GB, DE, CA, AU, SG, FR, NL, JP, HK, PL, IN, BR, MX, KR, TW, MY, AE, ID, VN |
| `data/treasury_banking.json` | 5 | Airwallex, Wise Business, Mercury, Brex, Traditional SWIFT Bank |
| `data/global_hiring_eor.json` | 6 | Deel, Remote, Rippling, Oyster, Airwallex Batch, Wise Batch |
| `data/vendors.json` | 20 | Canonical vendor registry and verified official pricing URLs (`expectedTokens` for drift detection) |

## TypeScript Usage Example

```ts
import { evaluateBillingScenario, buildFeeAuditRows } from './src/index';

const summary = evaluateBillingScenario({
  countryCode: 'SG',
  monthlyRevenueUSD: 25000,
  averageOrderValueUSD: 49,
  internationalSharePct: 75,
  subscriptionSharePct: 85,
  refundRatePct: 2.5,
  payoutCurrencyMode: 'local',
  includeSelfManagedTaxComplianceCost: true,
});

console.log(summary.winner.shortName, summary.winner.effectiveTakeRate24mPct + '%');
console.table(buildFeeAuditRows(summary.winner));
```

## Pricing Drift Audits & Tests

Run offline structural checks or live HTTP checks against all 20 official vendor pricing pages:

```bash
npm run audit:pricing
npm run audit:pricing:live
npm test
```

## Contributing Pricing Updates

Vendor fee tables drift frequently. If you spot a rate change (e.g., Polar tier caps, Delaware/Wyoming statutory fees, Stripe Managed country additions, or EOR seat pricing):

1. Open an issue or Pull Request editing the corresponding `data/*.json` file with a direct link to the official vendor documentation.
2. Run `npm run audit:pricing` and `npm test` to confirm all 14 unit assertions pass.

## License

- **Code & Calculation Engine (`src/`, `scripts/`, `tests/`)**: [MIT](./LICENSE)
- **Structured Fee Datasets (`data/*.json`)**: [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/) — attribution to [FeeRouter](https://feerouter.com/).
