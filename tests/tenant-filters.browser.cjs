const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const baseUrl = process.env.BROCORE_WEB_TEST_URL || 'http://localhost:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-tenant-filters-qa';
fs.mkdirSync(output, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    const page = await context.newPage();
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    const tenants = Array.from({ length: 65 }, (_, i) => ({ id: `tenant-${i}`, code: `tenant-${i}`,
      legalName: i === 64 ? 'Unique Brokerage' : `Organisation ${String(i).padStart(2, '0')}`,
      type: i % 2 ? 'AGENCY' : 'BROKER', product: i % 2 ? 'AGENTO' : 'BROCORE',
      status: i % 3 ? 'PENDING_ACTIVATION' : 'ACTIVE', createdAt: '2026-11-02T10:00:00Z' }));
    let fail = false, delay = 0;
    await page.route('**/api/v1/**', async route => {
      const url = new URL(route.request().url());
      const path = url.pathname.replace('/api/v1', '');
      let body = [], status = 200;
      if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'platform', passwordChangeRequired: false };
      else if (path === '/me') body = { user: { id: 'user', fullName: 'Platform Admin', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'platform', tenantCode: 'platform', tenantName: 'Platform', product: 'PLATFORM', permissions: ['tenant:read', 'tenant:onboard'], capabilities: [] };
      else if (path === '/reference-data') body = { version: 'test', lists: Object.fromEntries(Object.entries({
        tenantTypes: [['PLATFORM', 'Platform'], ['BROKER', 'Broker'], ['AGENCY', 'Agency'], ['INDIVIDUAL_AGENT', 'Individual agent'], ['IMF', 'Insurance marketing firm']],
        products: [['BROCORE', 'Brocore'], ['AGENTO', 'Agento']],
        tenantStatuses: [['PENDING_ACTIVATION', 'Awaiting activation'], ['ACTIVE', 'Active'], ['SUSPENDED', 'Suspended']],
      }).map(([key, values]) => [key, values.map(([code, label]) => ({ code, label, constraints: {} }))])) };
      else if (path === '/platform/tenants') {
        const q = Object.fromEntries(url.searchParams);
        requests.push(q);
        const needle = (q.name || '').trim().toLowerCase();
        const filtered = tenants.filter(t => (!q.status || t.status === q.status) && (!q.product || t.product === q.product)
          && (!q.type || t.type === q.type) && (!needle || t.legalName.toLowerCase().includes(needle) || t.code.toLowerCase().includes(needle)));
        const number = Number(q.page || 0), size = Number(q.size || 30);
        body = { content: filtered.slice(number * size, (number + 1) * size), page: number, size, totalElements: filtered.length, totalPages: Math.ceil(filtered.length / size) };
        if (fail) { status = 422; body = { detail: 'Tenant list unavailable.' }; }
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      }
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto(baseUrl + '/platform/tenants');
    await page.getByRole('button', { name: /Organisation 00/ }).waitFor();
    const search = page.getByRole('searchbox', { name: 'Search tenants' });
    await search.waitFor({ timeout: 3000 });
    await page.getByText('Showing 30 of 65', { exact: true }).waitFor();
    const rows = page.getByRole('list', { name: 'Tenants', exact: true }).getByRole('button');
    const firstDate = await rows.nth(0).getByText('Onboarded 2 Nov 2026', { exact: true }).boundingBox();
    const nextDate = await rows.nth(1).getByText('Onboarded 2 Nov 2026', { exact: true }).boundingBox();
    const activeBadge = await rows.nth(0).getByText('Active', { exact: true }).locator('..').boundingBox();
    const pendingBadge = await rows.nth(1).getByText('Awaiting activation', { exact: true }).locator('..').boundingBox();
    assert(Math.abs(firstDate.x - nextDate.x) <= 1, 'onboarding dates share a column');
    assert(Math.abs(activeBadge.x - pendingBadge.x) <= 1, 'different status badges share a column');
    assert(Math.abs(activeBadge.width - pendingBadge.width) <= 1, 'status chips have consistent width');
    assert(Math.abs(activeBadge.height - pendingBadge.height) <= 1, 'status chips have consistent height');
    const pendingLabel = await rows.nth(1).getByText('Awaiting activation', { exact: true }).boundingBox();
    assert(pendingLabel.width <= pendingBadge.width - 16, 'status label fits inside the chip');
    await page.getByRole('group', { name: 'Status', exact: true }).getByRole('button', { name: 'All 65', exact: true }).waitFor();
    await page.getByRole('group', { name: 'Status', exact: true }).getByRole('button', { name: 'Active 22', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Show more', exact: true }).click();
    await page.getByText('Showing 60 of 65', { exact: true }).waitFor();
    await search.fill('UNIQUE');
    await page.getByRole('button', { name: /Unique Brokerage/ }).waitFor();
    delay = 700;
    await search.fill('slow');
    await page.waitForRequest(request => new URL(request.url()).searchParams.get('name') === 'slow');
    delay = 0;
    await search.fill('UNIQUE');
    await search.press('Enter');
    await page.getByRole('button', { name: /Unique Brokerage/ }).waitFor();
    await page.waitForTimeout(800);
    assert.equal(await page.getByRole('button', { name: /Unique Brokerage/ }).count(), 1, 'stale search cannot replace newer results');
    assert(requests.some(q => q.name === 'UNIQUE' && q.page === '0'));
    assert.equal(await page.getByRole('button', { name: /Organisation 00/ }).count(), 0);
    await page.getByText('Showing 1 of 1', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Clear tenant search' }).click();
    assert.equal(await search.inputValue(), '');
    assert.equal(await search.evaluate(el => el === document.activeElement), true);
    await page.getByText('Showing 30 of 65', { exact: true }).waitFor();
    const statusGroup = page.getByRole('group', { name: 'Status', exact: true });
    await statusGroup.getByRole('button', { name: /Active/ }).click();
    await page.getByText('Showing 22 of 22', { exact: true }).waitFor();
    await page.getByRole('group', { name: 'Product', exact: true }).getByRole('button', { name: 'Brocore', exact: true }).click();
    await page.getByText('Showing 11 of 11', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Tenant type', exact: true }).click();
    await page.getByRole('option', { name: 'Agency', exact: true }).click();
    await page.getByText('No tenants match', { exact: true }).waitFor();
    assert(requests.some(q => q.type === 'AGENCY' && q.product === 'BROCORE' && q.status === 'ACTIVE' && q.page === '0'));
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await page.getByText('Showing 30 of 65', { exact: true }).waitFor();
    await search.fill('tenant-64');
    await search.press('Enter');
    await page.getByRole('button', { name: /Unique Brokerage/ }).waitFor();
    await search.fill('late');
    await page.getByRole('button', { name: 'Clear tenant search' }).click();
    await page.waitForTimeout(400);
    assert.equal(requests.some(q => q.name === 'late'), false, 'clearing cancels pending debounce');
    await search.dispatchEvent('compositionstart');
    await search.fill('Unique');
    await page.waitForTimeout(400);
    assert.equal(requests.some(q => q.name === 'Unique'), false, 'IME does not issue partial searches');
    await search.dispatchEvent('compositionend');
    await page.getByRole('button', { name: /Unique Brokerage/ }).waitFor();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await page.getByText('Showing 30 of 65', { exact: true }).waitFor();
    await page.screenshot({ path: output + '/desktop.png' });
    delay = 700;
    await search.fill('pending');
    await page.getByRole('status').filter({ hasText: 'Loading' }).waitFor();
    await page.getByText('No tenants match', { exact: true }).waitFor();
    delay = 0; fail = true;
    await search.fill('failure');
    await page.getByRole('alert').filter({ hasText: 'Tenant list unavailable.' }).waitFor();
    fail = false;
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await page.getByText('No tenants match', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Tenant type', exact: true }).click();
    const popup = page.getByRole('listbox');
    await page.waitForFunction(() => {
      const trigger = document.getElementById('tenant-type'), list = document.querySelector('[role="listbox"]');
      return trigger && list && Math.abs(trigger.getBoundingClientRect().width - list.getBoundingClientRect().width) <= 1;
    });
    const triggerBox = await page.getByRole('button', { name: 'Tenant type', exact: true }).boundingBox();
    const popupBox = await popup.boundingBox();
    assert(Math.abs(triggerBox.width - popupBox.width) <= 1);
    await page.screenshot({ path: output + '/mobile-select.png' });
    await page.keyboard.press('b');
    await page.keyboard.press('Enter');
    assert.match(await page.getByRole('button', { name: 'Tenant type', exact: true }).innerText(), /Broker/);
    await page.getByText('Showing 30 of 33', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: output + '/mobile.png' });
    assert.deepEqual(errors, []);
    console.log('PASS: tenant search/name/code, debounce/IME/clear, combined filters, pagination reset/totals, counts, loading/error/retry, mobile popup and keyboard');
    await context.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
