import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const projectRoot = resolve(import.meta.dirname, '..');
const args = new Set(process.argv.slice(2));
const isLive = args.has('--live');

const vendorsJson = JSON.parse(readFileSync(join(projectRoot, 'data/vendors.json'), 'utf8'));
const paymentJson = JSON.parse(readFileSync(join(projectRoot, 'data/payment_mor_providers.json'), 'utf8'));
const entityJson = JSON.parse(readFileSync(join(projectRoot, 'data/us_entity_stacks.json'), 'utf8'));
const treasuryJson = JSON.parse(readFileSync(join(projectRoot, 'data/treasury_banking.json'), 'utf8'));
const hiringJson = JSON.parse(readFileSync(join(projectRoot, 'data/global_hiring_eor.json'), 'utf8'));
const jurisdictionJson = JSON.parse(readFileSync(join(projectRoot, 'data/founder_jurisdictions.json'), 'utf8'));

const vendors = Object.values(vendorsJson.vendors);

let schemaErrors = 0;
for (const v of vendors) {
  for (const field of ['id', 'name', 'officialUrl', 'pricingUrl', 'lastVerifiedAt']) {
    if (!v[field]) {
      console.error(`Missing field "${field}" on vendor ${v.id}`);
      schemaErrors++;
    }
  }
  try {
    new URL(v.officialUrl);
    new URL(v.pricingUrl);
  } catch {
    console.error(`Invalid URL on vendor ${v.id}`);
    schemaErrors++;
  }
}

if (paymentJson.providers.length < 8) schemaErrors++;
if (entityJson.stacks.length < 4) schemaErrors++;
if (treasuryJson.providers.length < 5) schemaErrors++;
if (hiringJson.providers.length < 5) schemaErrors++;
if (jurisdictionJson.jurisdictions.length < 20) schemaErrors++;

if (schemaErrors > 0) {
  console.error(`Offline schema validation failed with ${schemaErrors} errors.`);
  process.exit(1);
}

console.log(
  `OFFLINE_SCHEMA_OK: ${vendors.length} vendors, ${paymentJson.providers.length} billing providers, ${entityJson.stacks.length} US entity stacks, ${treasuryJson.providers.length} treasury accounts, ${hiringJson.providers.length} hiring platforms, ${jurisdictionJson.jurisdictions.length} jurisdictions.`,
);

if (!isLive) {
  process.exit(0);
}

console.log('Running live HTTP pricing endpoint checks...');
let warnings = 0;

for (const v of vendors) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const resp = await fetch(v.pricingUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'FeeRouter-PricingAuditor/1.0 (+https://feerouter.com/methodology)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    const text = await resp.text();
    const matchedTokens = (v.expectedTokens || []).filter((tok) =>
      text.toLowerCase().includes(String(tok).toLowerCase()),
    );
    const ok = resp.status >= 200 && resp.status < 400;
    console.log(
      `[${ok ? 'OK' : 'WARN'}] ${v.id} -> HTTP ${resp.status} | matched ${matchedTokens.length}/${(v.expectedTokens || []).length} tokens (${v.pricingUrl})`,
    );
    if (!ok) warnings++;
  } catch (err) {
    console.log(`[WARN] ${v.id} -> fetch failed (${err.message})`);
    warnings++;
  } finally {
    clearTimeout(timer);
  }
}

console.log(`Live audit finished with ${warnings} HTTP/Bot-protection notice(s).`);
