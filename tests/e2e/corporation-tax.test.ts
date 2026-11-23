import { expect as pw } from '@playwright/test';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approvedYear, type ApprovedYear } from '../helpers/approved-year';
import { bearer, createUser, orgPath, type Stack, type TestUser } from '../helpers/stack';
import { WEB, signIn, startWeb, stopWeb, type WebStack } from '../helpers/web';

/**
 * V4-M6 (DEC-104, DEC-050) in a real browser over the real stack: an accountant sets up the CT period of a synthetic approved year, enters the
 * opening balances and stores the capital allowances; an administrator verifies the balances; the accountant prepares the computation and a
 * partner approves it; the partner starts and validates the return and is refused the declaration in the API's words; the owner records it,
 * submits and reads the status through the test stand-in. A reviewer reads with no action. The rules and box numbers are synthetic fixtures,
 * entered and verified through the API in the setup. Nothing reaches HMRC.
 */
let w: WebStack, stack: Stack, browser: Browser;
let owner: TestUser;
let y: ApprovedYear;
const SOURCE = { url: 'https://example.invalid/synthetic', provision: 'Synthetic provision (test fixture)', retrievedOn: '2026-01-01' };
const FIELDS = ['turnover', 'tradingProfits', 'tradingLossesBroughtForwardUsed', 'netTradingProfits', 'nonTradingLoanRelationships', 'propertyIncome', 'chargeableGains', 'lossCarriedBackFromLaterPeriod',
  'taxableTotalProfits', 'associatedCompanies', 'fy1.financialYear', 'fy1.profit', 'fy1.rate', 'fy1.taxAtRate', 'fy1.marginalRelief', 'fy2.financialYear', 'fy2.profit', 'fy2.rate', 'fy2.taxAtRate',
  'fy2.marginalRelief', 'corporationTaxAtRates', 'marginalReliefTotal', 'corporationTaxChargeable', 'taxPayable', 'losses.tradingLossOfPeriod', 'losses.carriedBack', 'losses.carriedForward'];
const call = (u: TestUser, m: 'get' | 'post' | 'put', p: string, b?: object) => stack.api()[m](orgPath(owner, p)).set(bearer(u.token)).send(b);
const ok = async (r: Promise<{ status: number; body: any }>, status = 200) => { const x = await r; expect(x.status, JSON.stringify(x.body)).toBe(status); return x.body; };
const c = (p: string) => `/companies/${y.company.id}${p}`;
const open = async (u: TestUser, tab?: string): Promise<Page> => {
  const p = await signIn(browser, u.email);
  await p.goto(`${WEB}/org/${owner.organisationId}${c('/corporation-tax')}`);
  if (tab) await p.getByTestId('ct-tabs').getByRole('link', { name: tab }).click();
  return p;
};

beforeAll(async () => {
  w = await startWeb();
  ({ stack, browser } = w);
  owner = await createUser(stack, { type: 'PRACTICE' });
  y = await approvedYear(stack, owner, { name: 'Screen CT Ltd', companyNumber: '06789012', standardCode: 'SYN-CT6' });
  // the accounts' iXBRL document (V3), the CT rules and the computation mapping, all synthetic and verified by a second person
  const v = await ok(call(y.author, 'post', '/ixbrl/taxonomy-versions', { label: 'Accounts mapping', standardCode: y.standardCode, entryPoint: 'https://example.invalid/tax/entry.xsd',
    namespaces: { bus: 'https://example.invalid/bus' }, entityScheme: 'https://example.invalid/registry', effectiveFrom: '2020-01-01', source: SOURCE }), 201);
  await ok(call(y.author, 'post', `/ixbrl/taxonomy-versions/${v.id}/entries`, { sourceKind: 'COMPANY', sourceKey: 'company.name', concept: 'bus:EntityName', dataType: 'TEXT', periodType: 'DURATION', mandatory: true }), 201);
  await ok(call(owner, 'post', `/ixbrl/taxonomy-versions/${v.id}/verify`, { notes: 'Checked against the synthetic taxonomy' }));
  await ok(call(y.accountant, 'post', c('/ixbrl-documents'), { yearStart: y.yearStart }), 201);
  const ctc = await ok(call(y.author, 'post', '/ixbrl/taxonomy-versions', { label: 'CT computation mapping', standardCode: 'CT-COMP', entryPoint: 'https://example.invalid/ct.xsd',
    namespaces: { ct: 'https://example.invalid/ct' }, entityScheme: 'https://example.invalid/utr', effectiveFrom: '2020-01-01', source: SOURCE }), 201);
  await ok(call(y.author, 'post', `/ixbrl/taxonomy-versions/${ctc.id}/entries`, { sourceKind: 'FACT', sourceKey: 'ct.taxableTotalProfits', concept: 'ct:TaxableTotalProfits', dataType: 'MONETARY', periodType: 'DURATION', decimals: 2, mandatory: true }), 201);
  await ok(call(owner, 'post', `/ixbrl/taxonomy-versions/${ctc.id}/verify`, { notes: 'Checked against the synthetic computation taxonomy' }));
  const rules: [string, object][] = [['PERIOD_MAX_MONTHS', { months: 12 }], ['AIA_LIMIT', { annualLimit: '1000000' }], ['WDA_RATES', { mainRate: '18', specialRate: '6' }], ['SMALL_POOL_LIMIT', { limit: '1000' }],
    ['CT_RATES', { mainRate: '25', smallProfitsRate: '19', lowerLimit: '50000', upperLimit: '250000', marginalReliefFraction: { numerator: 3, denominator: 200 } }],
    ['CT600_FORM', { formVersion: 'CT600 (synthetic fixture)', boxes: Object.fromEntries(FIELDS.map((f, n) => [f, 100 + n])) }]];
  for (const [kind, parameters] of rules) {
    const r = await ok(call(y.accountant, 'post', c('/ct-rules'), { kind, effectiveFrom: '2020-01-01', parameters, source: SOURCE }), 201);
    if (kind !== 'CT600_FORM') await ok(call(owner, 'post', c(`/ct-rules/${r.id}/verify`), { notes: 'Checked the synthetic fixture' }));
  }
  for (const a of (await ok(call(owner, 'get', c('/fixed-assets')))).items) await ok(call(y.accountant, 'post', c(`/fixed-assets/${a.id}/tax`), { category: 'MAIN_POOL', reason: 'Plant in the main pool (synthetic)' }));
}, 300_000);
afterAll(async () => { await stopWeb(w ?? {}); });

describe('V4-M6 Corporation Tax in the browser', () => {
  it('an accountant sets up the CT period of the accounts year; the problems say what is missing', async () => {
    const p = await open(y.accountant);
    await pw(p.getByRole('navigation', { name: 'Bookkeeping' }).getByRole('link', { name: 'Corporation Tax' })).toHaveAttribute('aria-current', 'page');
    await p.getByLabel('Accounts year').selectOption({ index: 1 });
    await p.getByRole('button', { name: 'Set up the periods' }).click();
    await pw(p.getByTestId('ct-title')).toHaveText(`Company Tax Return for ${y.yearStart} to ${y.yearEnd}`);
    await pw(p.getByTestId('ct-problems')).toContainText('associated companies');
    await p.getByText('Set the associated companies').click();
    await p.getByLabel('Associated companies').fill('0');
    await p.getByLabel('Reason').first().fill('No associated companies (synthetic)');
    await p.getByRole('button', { name: 'Save', exact: true }).click();
    await pw(p.getByTestId('ct-associated')).toHaveText('None');
    await p.getByText('Set the UTR').click();
    await p.getByLabel('UTR (10 digits)').fill('1234567890');
    await p.getByTestId('ct-profile').getByLabel('Reason').fill('From the synthetic notice to file');
    await p.getByRole('button', { name: 'Save the UTR' }).click();
    await pw(p.getByTestId('ct-utr')).toHaveText('1234567890');
    await p.context().close();
  });

  it('the accountant enters the opening balances with evidence; an administrator verifies them', async () => {
    const p = await open(y.accountant, 'Capital allowances');
    for (const pool of ['Main pool', 'Special rate pool']) {
      if (!(await p.getByLabel('Pool').isVisible())) await p.getByText('Enter an opening balance').click();
      await p.getByLabel('Pool').selectOption({ label: pool });
      await p.getByLabel('Written-down value').fill('0');
      await p.getByLabel('Evidence').selectOption({ index: 1 });
      await p.getByLabel('Reason').fill('A new company: nothing brought forward');
      await p.getByRole('button', { name: 'Enter the balance' }).click();
      await pw(p.getByRole('status').filter({ hasText: 'Entered' })).toBeVisible();
    }
    await pw(p.getByTestId('ca-openings').locator('tbody tr')).toHaveCount(2);
    await p.getByTestId('ct-tabs').getByRole('link', { name: 'Losses' }).click();
    await p.getByText('Enter losses brought forward').click();
    await p.getByLabel('Losses brought forward').fill('0');
    await p.getByLabel('Evidence').selectOption({ index: 1 });
    await p.getByLabel('Reason').fill('A new company: no losses brought forward');
    await p.getByRole('button', { name: 'Enter the balance' }).click();
    await pw(p.getByTestId('ct-loss-openings').locator('tbody tr')).toHaveCount(1);
    await p.context().close();
    const a = await open(y.author, 'Capital allowances');
    for (let n = 0; n < 2; n++) {
      await a.getByLabel('Balance to verify').selectOption({ index: 1 });
      await a.getByLabel('What you checked').fill('Agreed: the company started in 2025');
      await a.getByRole('button', { name: 'Verify the balance' }).click();
      await pw(a.getByTestId('ca-openings').getByText('Verified', { exact: true })).toHaveCount(n + 1);
    }
    await a.getByTestId('ct-tabs').getByRole('link', { name: 'Losses' }).click();
    await a.getByLabel('Balance to verify').selectOption({ index: 1 });
    await a.getByLabel('What you checked').fill('Agreed: the company started in 2025');
    await a.getByRole('button', { name: 'Verify the balance' }).click();
    await pw(a.getByTestId('ct-loss-openings').getByText('Verified', { exact: true })).toHaveCount(1);
    await a.context().close();
  });

  it('the accountant stores the capital allowances and prepares the computation; a partner approves it; the CT600 appears', async () => {
    const p = await open(y.accountant, 'Capital allowances');
    await p.getByRole('button', { name: 'Store the capital allowances' }).click();
    await pw(p.getByTestId('ca-stored')).toContainText('Stored');
    await p.getByTestId('ct-tabs').getByRole('link', { name: 'Computation and return' }).click();
    await pw(p.getByTestId('ct-computation')).toContainText('Profits chargeable to Corporation Tax');
    await p.getByRole('button', { name: 'Prepare the computation' }).click();
    await pw(p.getByTestId('ct-awaiting')).toHaveText('Waiting');
    await pw(p.getByRole('button', { name: 'Approve the computation' })).toHaveCount(0);
    await p.context().close();
    const q = await open(y.partner);
    await q.getByLabel('What you reviewed').fill('Reviewed the synthetic computation');
    await q.getByRole('button', { name: 'Approve the computation' }).click();
    await pw(q.getByTestId('ct-approved')).toHaveText('Approved');
    await pw(q.getByTestId('ct-up-to-date')).toBeVisible();
    await pw(q.getByRole('button', { name: 'Prepare the computation' })).toHaveCount(0);
    await pw(q.getByTestId('ct600').locator('tr[data-field="taxableTotalProfits"]')).toContainText('Profits chargeable to Corporation Tax');
    await q.context().close();
  });

  it('an administrator verifies the CT600 box map on the rules tab', async () => {
    const a = await open(y.author, 'Rules');
    await pw(a.getByTestId('ct-rule-list').locator('tr', { hasText: 'CT600 box map' })).toContainText('Not verified');
    await a.getByLabel('Rule to verify').selectOption({ label: 'CT600 box map from 2020-01-01' });
    await a.getByLabel('What you checked against the source').fill('Checked the synthetic box map');
    await a.getByRole('button', { name: 'Verify the rule' }).click();
    await pw(a.getByTestId('ct-rule-list').locator('tr', { hasText: 'CT600 box map' })).toContainText('Verified');
    await a.context().close();
  });

  it('a partner starts and validates the return and is refused the declaration; the owner declares, submits and reads the status', async () => {
    const p = await open(y.partner, 'Submissions');
    await p.getByRole('button', { name: 'Start the return' }).click();
    await pw(p.getByTestId('ct-return')).toHaveAttribute('data-status', 'DRAFT');
    await p.getByRole('button', { name: 'Validate' }).click();
    await pw(p.getByTestId('ct-return')).toHaveAttribute('data-status', 'VALIDATED');
    const declare = async (q: Page) => {
      await q.getByLabel('Declared by').selectOption({ label: 'Synthetic Director' });
      await q.getByLabel('Declared on').fill('2026-03-20');
      await q.getByLabel('Evidence of the declaration').selectOption({ index: 1 });
      await q.getByRole('button', { name: 'Record the declaration' }).click();
    };
    await declare(p);
    await pw(p.locator('main').getByRole('alert')).toContainText('someone other than the person who validated');
    await p.context().close();
    const o = await open(owner, 'Submissions');
    await declare(o);
    await pw(o.getByTestId('ct-return')).toHaveAttribute('data-status', 'AUTHORISED');
    await o.getByRole('button', { name: 'Submit to HMRC' }).click();
    await pw(o.getByTestId('ct-return')).toHaveAttribute('data-status', 'SUBMITTED');
    await o.getByRole('button', { name: 'Read the status' }).click();
    await pw(o.getByTestId('ct-return')).toHaveAttribute('data-status', 'ACCEPTED');
    await pw(o.getByTestId('ct-hmrc-reference')).toHaveText(/^FAKE-CT-[0-9A-F]{16}-IRMARK$/);
    await pw(o.getByTestId('ct-return-events').locator('tbody tr')).toHaveCount(5);
    await o.getByTestId('ct-tabs').getByRole('link', { name: 'Computation and return' }).click();
    await pw(o.getByTestId('ct600').locator('tr[data-field="taxableTotalProfits"] td').first()).toHaveText('108');
    await pw(o.getByTestId('ct-attachments').getByRole('link', { name: 'Tax computation in iXBRL' })).toHaveAttribute('href', /\/ct-returns\/.+\/computation-ixbrl$/);
    await o.context().close();
  });

  it('a reviewer reads the computation and the rules with no action', async () => {
    const r = await open(y.reviewer);
    await pw(r.getByTestId('ct-approved')).toHaveText('Approved');
    await pw(r.locator('main').getByRole('button')).toHaveCount(0);
    await r.getByTestId('ct-tabs').getByRole('link', { name: 'Rules' }).click();
    await pw(r.getByTestId('ct-rule-list').locator('tr', { hasText: 'CT600 box map' })).toContainText('Verified');
    await pw(r.getByRole('button', { name: 'Verify the rule' })).toHaveCount(0);
    await r.context().close();
  });

  // UI-1 (DEC-076): screenshots of each tab for the design record, only when SCREENS_OUT names a folder
  it.skipIf(!process.env.SCREENS_OUT)('screenshots of each tab', async () => {
    const { mkdirSync } = await import('node:fs');
    mkdirSync(process.env.SCREENS_OUT!, { recursive: true });
    const p = await open(owner);
    await p.setViewportSize({ width: 1440, height: 1100 });
    for (const [tab, name] of [['Computation and return', 'computation'], ['Adjustments', 'adjustments'], ['Capital allowances', 'allowances'], ['Losses', 'losses'], ['Submissions', 'submissions'], ['Rules', 'rules']]) {
      await p.getByTestId('ct-tabs').getByRole('link', { name: tab }).click();
      await p.waitForLoadState('networkidle'); await p.waitForTimeout(400);
      await p.screenshot({ path: `${process.env.SCREENS_OUT}/corporation-tax-${name}-desktop.png`, fullPage: true });
    }
    await p.context().close();
  });
});
