const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BROCORE_WEB_TEST_URL || 'http://127.0.0.1:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-servicing-rules-qa';
fs.mkdirSync(output, { recursive: true });

const healthDefault = { lob: 'HEALTH', source: 'LOB_DEFAULT', renewalWindowDays: 60, graceDaysMonthly: 15, graceDaysOther: 30, graceCover: 'PER_POLICY', freeLookDays: 30, freeLookOnRenewal: false, refundBases: ['FREE_LOOK', 'PRO_RATA', 'INSURER_QUOTED', 'NONE'], version: 0 };
const lobs = [
  { lob: 'HEALTH', group: 'HEALTH', label: 'Health', sortOrder: 110, enabled: true, casesEnabled: true, certificateMode: 'NONE', insurerCategories: ['GENERAL', 'HEALTH'], businessTypes: ['NEW'], planTypes: [] },
  { lob: 'TRAVEL', group: 'TRAVEL', label: 'Travel', sortOrder: 310, enabled: true, casesEnabled: false, certificateMode: 'NONE', insurerCategories: ['GENERAL'], businessTypes: ['NEW'], planTypes: [] },
];
const insurer = { id: 'insurer', name: 'Example Health Insurance', code: 'EXH', category: 'HEALTH', status: 'ACTIVE' };
const product = { id: 'product', insurerId: 'insurer', insurerName: insurer.name, insurerCategory: 'HEALTH', lob: 'HEALTH', name: 'Optima Example', status: 'ACTIVE', certificateUnderMaster: false, paymentBeforeSubmit: false, version: 0, planTypes: [], variants: [], versions: [] };

async function setup(browser, width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
  let health = { ...healthDefault }, productRule = { ...healthDefault, productId: 'product' };
  const writes = [];
  let failNext = false;
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname.replace('/api/v1', '');
    let body = [], status = 200;
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'platform', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Platform Admin', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'platform', tenantCode: 'platform', tenantName: 'Platform', product: 'PLATFORM', permissions: ['lob:manage', 'product:manage', 'insurer:manage'], capabilities: [] };
    else if (path === '/reference-data') body = { version: 'test', lists: {
      lobs: lobs.map(l => ({ code: l.lob, label: l.label, constraints: { group: l.group, enabled: true, casesEnabled: true, insurerCategories: l.insurerCategories, businessTypes: ['NEW'], planTypes: [] } })),
      lobGroups: [{ code: 'HEALTH', label: 'Health', constraints: {} }, { code: 'TRAVEL', label: 'Travel', constraints: {} }],
      insurerCategories: [{ code: 'HEALTH', label: 'Health', constraints: {} }, { code: 'GENERAL', label: 'General', constraints: {} }],
      masterStatuses: [{ code: 'ACTIVE', label: 'Active', constraints: {} }],
    } };
    else if (path === '/platform/lobs') body = lobs;
    else if (path === '/platform/lobs/HEALTH/servicing-rule') {
      if (req.method() === 'PUT') {
        const sent = req.postDataJSON(); writes.push(sent);
        if (failNext) { failNext = false; status = 409; body = { code: 'CONCURRENT_MODIFICATION', detail: 'Someone else changed this rule.' }; }
        else { health = { ...health, ...sent, graceDaysMonthly: sent.graceDaysMonthly, graceDaysOther: sent.graceDaysOther, version: health.version + 1 }; body = health; }
      } else body = health;
    } else if (path === '/platform/lobs/TRAVEL/servicing-rule') body = { lob: 'TRAVEL', source: 'NONE', graceCover: 'PER_POLICY', freeLookOnRenewal: false, refundBases: ['INSURER_QUOTED', 'NONE'] };
    else if (path === '/insurance-companies') body = [insurer];
    else if (path === '/platform/insurance-products') body = [product];
    else if (path === '/platform/insurance-products/product') body = product;
    else if (path === '/platform/insurance-products/product/servicing-rule') {
      if (req.method() === 'PUT') { const sent = req.postDataJSON(); writes.push(sent); productRule = { ...productRule, ...sent, source: 'PRODUCT', version: 0 }; body = productRule; }
      else if (req.method() === 'DELETE') { productRule = { ...health, productId: 'product' }; body = productRule; }
      else body = productRule;
    } else if (path.endsWith('/aliases')) body = [];
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { context, page, errors, writes, failNext: () => { failNext = true; } };
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    // LOB default on the Lines of business page.
    let s = await setup(browser); let { page } = s;
    await page.goto(base + '/platform/lobs');
    await page.getByRole('heading', { name: 'Lines of business' }).waitFor();
    await page.getByRole('button', { name: 'Servicing rules' }).first().click();
    await page.getByRole('heading', { name: 'Health: servicing rules' }).waitFor();
    await page.getByText('15 / 30 days', { exact: true }).waitFor();
    await page.getByText('LOB default', { exact: true }).waitFor();
    await page.screenshot({ path: output + '/lob-desktop.png' });
    await page.getByRole('button', { name: 'Edit rule' }).click();
    await page.getByLabel('Other frequencies').fill('');
    await page.getByRole('button', { name: 'Save rule' }).click();
    await page.getByText('Give both grace values, or neither').waitFor();
    assert.equal(s.writes.length, 0);
    await page.getByLabel('Other frequencies').fill('45');
    s.failNext();
    await page.getByRole('button', { name: 'Save rule' }).click();
    await page.getByText(/changed|someone/i).first().waitFor();
    assert.equal(await page.getByLabel('Other frequencies').inputValue(), '45');
    await page.getByRole('button', { name: 'Save rule' }).click();
    await page.getByText('15 / 45 days', { exact: true }).waitFor();
    assert.equal(s.writes.at(-1).graceDaysOther, 45);
    assert.equal(s.writes.at(-1).version, 0);
    assert.deepEqual(s.writes.at(-1).refundBases, ['PRO_RATA', 'FREE_LOOK', 'INSURER_QUOTED', 'NONE']);
    await page.keyboard.press('Escape');
    // A LOB without a rule says so and offers to add one.
    await page.getByRole('button', { name: 'Servicing rules' }).nth(1).click();
    await page.getByText(/No rule yet/).waitFor();
    await page.getByRole('button', { name: 'Add rule' }).waitFor();
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // Product override on the product master.
    s = await setup(browser); page = s.page;
    await page.goto(base + '/platform/insurers');
    await page.getByRole('button', { name: /Example Health Insurance/ }).click();
    await page.getByRole('button', { name: /Optima Example/ }).click();
    await page.getByRole('heading', { name: /Servicing rules/ }).waitFor();
    await page.getByRole('button', { name: 'Override for this product' }).click();
    await page.getByLabel('Free-look period').fill('15');
    await page.getByRole('button', { name: 'Save override' }).click();
    await page.getByText('15 days from document receipt', { exact: true }).waitFor();
    assert.equal(s.writes.at(-1).version, undefined);
    assert.equal(s.writes.at(-1).freeLookDays, 15);
    await page.getByText('Product', { exact: true }).waitFor();
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'Use LOB default' }).click();
    await page.getByText('30 days from document receipt', { exact: true }).waitFor();
    await page.screenshot({ path: output + '/product-desktop.png' });
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // Phone width: the sheet and form fit.
    s = await setup(browser, 390); page = s.page;
    await page.goto(base + '/platform/lobs');
    await page.getByRole('button', { name: 'Servicing rules' }).first().click();
    await page.getByRole('button', { name: 'Edit rule' }).click();
    await page.getByLabel('Monthly').waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false);
    await page.waitForTimeout(400);
    await page.screenshot({ path: output + '/phone.png', animations: 'disabled' });
    assert.deepEqual(s.errors, []);
    await s.context.close();
    console.log('servicing rules browser checks passed');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
