const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const baseUrl = process.env.BROCORE_WEB_TEST_URL || 'http://localhost:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-aliases-qa';
fs.mkdirSync(output, { recursive: true });

async function setup(browser, width = 1440, permissions = ['insurer:manage']) {
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let names = ['Former Insurance Limited'];
  let failRead = false, failSave = false, writes = 0, reads = 0;
  const insurer = { id: 'insurer', name: 'Example Insurance', code: 'EXAMPLE', category: 'GENERAL', status: 'ACTIVE' };
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    let body = [], status = 200;
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'platform', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Master Manager', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'platform', tenantCode: 'platform', tenantName: 'Platform', product: 'PLATFORM', permissions, capabilities: [] };
    else if (path === '/reference-data') body = { version: 'test', lists: {
      insurerCategories: [{ code: 'GENERAL', label: 'General', constraints: {} }],
      masterStatuses: [{ code: 'ACTIVE', label: 'Active', constraints: {} }],
    } };
    else if (path === '/insurance-companies') body = [insurer];
    else if (path.endsWith('/aliases')) {
      if (request.method() === 'PUT') {
        writes++;
        if (failSave) { status = 422; body = { detail: 'Alias could not be saved. Try again.' }; }
        else { names = request.postDataJSON().names; body = names; }
      } else {
        reads++;
        if (failRead) { status = 422; body = { detail: 'Alias list unavailable.' }; }
        else body = names;
      }
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto(baseUrl + '/platform/insurers');
  return { context, page, errors, reads: () => reads, writes: () => writes, failRead: value => { failRead = value; }, failSave: value => { failSave = value; } };
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    const state = await setup(browser);
    const { page } = state;
    await page.getByRole('button', { name: /Example Insurance/ }).click();
    await page.getByText('Former Insurance Limited', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Edit aliases' }).click();
    const field = page.getByRole('textbox', { name: 'Alias names' });
    await field.fill('Former Insurance Limited\nExample GI');
    await page.getByRole('button', { name: 'Save aliases', exact: true }).click();
    await page.getByText('Example GI', { exact: true }).waitFor();
    assert.equal(state.writes(), 1);
    await page.screenshot({ path: output + '/desktop.png', animations: 'disabled' });
    await page.getByRole('button', { name: 'Edit aliases' }).click();
    assert.equal(await field.inputValue(), 'Former Insurance Limited\nExample GI');
    await field.fill('a'.repeat(201));
    await page.getByRole('button', { name: 'Save aliases', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Each alias must be at most 200 characters.' }).waitFor();
    assert.equal(state.writes(), 1);
    await field.fill(Array.from({ length: 101 }, (_, i) => 'Alias ' + i).join('\n'));
    await page.getByRole('button', { name: 'Save aliases', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Enter at most 100 aliases.' }).waitFor();
    assert.equal(state.writes(), 1);
    await field.fill('Retry Name');
    state.failSave(true);
    await page.getByRole('button', { name: 'Save aliases', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Alias could not be saved.' }).waitFor();
    assert.equal(await field.inputValue(), 'Retry Name');
    state.failSave(false);
    await page.getByRole('button', { name: 'Save aliases', exact: true }).click();
    await page.getByText('Retry Name', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Edit aliases' }).click();
    await field.fill('Unsaved');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('button', { name: 'Keep editing' }).click();
    assert.equal(await field.inputValue(), 'Unsaved');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('button', { name: 'Discard changes' }).click();
    await page.getByText('Retry Name', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Edit aliases' }).click();
    await field.fill('');
    await page.getByRole('button', { name: 'Save aliases', exact: true }).click();
    await page.getByText('No aliases yet.', { exact: false }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: /Example Insurance/ }).click();
    await page.getByText('No aliases yet.', { exact: false }).waitFor();
    assert.deepEqual(state.errors, []);
    await state.context.close();

    const mobile = await setup(browser, 390);
    mobile.failRead(true);
    await mobile.page.getByRole('button', { name: /Example Insurance/ }).click();
    await mobile.page.getByRole('alert').filter({ hasText: 'Alias list unavailable.' }).waitFor();
    assert.equal(await mobile.page.getByRole('button', { name: 'Edit aliases' }).isDisabled(), true);
    mobile.failRead(false);
    await mobile.page.getByRole('button', { name: 'Try again' }).click();
    await mobile.page.getByText('Former Insurance Limited', { exact: true }).waitFor();
    await mobile.page.getByRole('button', { name: 'Edit aliases' }).click();
    await mobile.page.getByRole('textbox', { name: 'Alias names' }).focus();
    await mobile.page.keyboard.insertText('Mobile Insurance');
    await mobile.page.keyboard.press('Tab');
    await mobile.page.waitForFunction(() => {
      const rect = document.getElementById('alias-names')?.getBoundingClientRect();
      return rect && rect.left >= 0 && rect.right <= innerWidth;
    });
    await mobile.page.screenshot({ path: output + '/mobile.png' });
    assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(mobile.errors, []);
    await mobile.context.close();

    const restricted = await setup(browser, 1440, ['entity:read']);
    await restricted.page.waitForURL(baseUrl + '/');
    assert.equal(await restricted.page.getByRole('button', { name: 'Edit aliases' }).count(), 0);
    assert.equal(restricted.reads(), 0);
    assert.deepEqual(restricted.errors, []);
    await restricted.context.close();
    console.log('PASS: alias viewing, save/reopen, clear/reload, validation, failed save/retry, unsaved changes, read failure/retry, mobile and permissions');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
