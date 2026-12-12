// Browser plugin not available; use the repository's Playwright fixture workflow.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BROCORE_WEB_TEST_URL || 'http://localhost:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-roles-qa';
fs.mkdirSync(output, { recursive: true });

async function setup(browser, width, admin = true) {
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  const page = await context.newPage();
  const errors = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
  const permissions = [
    { code: 'role:read', module: 'access', description: 'View roles' },
    { code: 'role:manage', module: 'access', description: 'Manage roles' },
    { code: 'lead:read', module: 'lead', description: 'View leads' },
  ];
  const roles = [
    { id: 'admin', code: 'TENANT_ADMIN', name: 'Admin', dataScope: 'TENANT', system: true, permissions: permissions.map(p => p.code), inheritsRoles: [] },
    { id: 'sales', code: 'SALES', name: 'Sales', dataScope: 'SELF', system: true, permissions: ['lead:read'], inheritsRoles: [] },
    { id: 'manager', code: 'SALES_MANAGER', name: 'Sales Manager', dataScope: 'SUBORDINATES', system: true, permissions: [], inheritsRoles: ['SALES'] },
    { id: 'operations', code: 'OPERATIONS', name: 'Operations', dataScope: 'TENANT', system: true, permissions: ['lead:read'], inheritsRoles: [] },
    { id: 'custom', code: 'CUSTOM', name: 'Custom', dataScope: 'SELF', system: false, permissions: ['lead:read'], inheritsRoles: [] },
  ];
  let failImpact = false, failSave = false;
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname.replace('/api/v1', '');
    let body = [], status = 200;
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'tenant', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Tenant Admin', status: 'ACTIVE', mustChangePassword: false, roles: [admin ? 'TENANT_ADMIN' : 'DELEGATE'] }, tenantId: 'tenant', tenantCode: 'tenant', tenantName: 'Tenant', product: 'BROCORE', businessEntitySetupRequired: false, permissions: permissions.map(p => p.code), capabilities: ['CUSTOM_ROLES'] };
    else if (path === '/reference-data') body = { version: 'test', lists: {} };
    else if (path === '/roles' && req.method() === 'GET') body = roles;
    else if (path === '/permissions' || path === '/permissions/grantable') body = permissions;
    else if (path.endsWith('/impact')) {
      if (failImpact) { failImpact = false; status = 403; body = { code: 'FORBIDDEN', detail: 'Impact review unavailable. Try again.' }; }
      else body = { affectedUsers: 3, inheritingRoles: ['SALES_MANAGER'] };
    } else if (req.method() === 'PUT' && path.startsWith('/roles/')) {
      if (failSave) { failSave = false; status = 409; body = { code: 'CONCURRENT_MODIFICATION', detail: 'Role changed. Review and try again.' }; }
      else { const role = roles.find(r => r.id === path.split('/')[2]); const sent = req.postDataJSON(); writes.push(sent); Object.assign(role, sent); body = role; }
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto(base + '/setup/roles');
  await page.getByRole('heading', { name: 'Roles & access', exact: true }).waitFor();
  return { context, page, errors, writes, failImpact: () => { failImpact = true; }, failSave: () => { failSave = true; } };
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    for (const width of [1440, 390]) {
      const f = await setup(browser, width);
      const { page } = f;
      assert.equal(new URL(page.url()).pathname, '/setup/roles');
      assert(await page.title());
      await page.getByRole('button', { name: /^Admin Sees/ }).click();
      const admin = page.getByRole('dialog', { name: 'Admin', exact: true });
      await admin.getByText('Built-in · protected', { exact: true }).waitFor();
      assert.equal(await admin.getByRole('button', { name: 'Edit role', exact: true }).count(), 0);
      assert.equal(await admin.getByRole('button', { name: 'Delete', exact: true }).count(), 0);
      await admin.getByRole('button', { name: 'Back', exact: true }).click();

      for (const name of ['Operations', 'Sales Manager']) {
        await page.getByRole('button', { name: new RegExp(`^${name} Sees`) }).click();
        const sheet = page.getByRole('dialog', { name, exact: true });
        await sheet.getByRole('button', { name: 'Edit role', exact: true }).waitFor();
        assert.equal(await sheet.getByRole('button', { name: 'Delete', exact: true }).count(), 0);
        await sheet.getByRole('button', { name: 'Back', exact: true }).click();
      }

      await page.getByRole('button', { name: /^Sales Sees/ }).click();
      await page.getByRole('button', { name: 'Edit role', exact: true }).click();
      const form = page.getByRole('dialog', { name: 'Edit Sales', exact: true });
      await form.getByLabel('Name', { exact: false }).fill('Sales revised');
      await form.getByRole('checkbox', { name: 'View leads', exact: true }).uncheck();
      f.failImpact();
      await form.getByRole('button', { name: 'Save role', exact: true }).click();
      await form.getByText('Impact review unavailable. Try again.', { exact: true }).waitFor();
      assert.equal(f.writes.length, 0);
      assert.equal(await form.getByLabel('Name', { exact: false }).inputValue(), 'Sales revised');

      await form.getByRole('button', { name: 'Save role', exact: true }).click();
      let review = page.getByRole('dialog', { name: 'Save changes to Sales?', exact: true });
      await review.getByText(/changes access for 3 users/).waitFor();
      await review.getByText('Also affects: Sales Manager.', { exact: true }).waitFor();
      assert.equal(f.writes.length, 0, 'review does not write');
      assert.equal(await review.getByRole('button', { name: 'Keep editing' }).evaluate(el => el === document.activeElement), true);
      await page.screenshot({ path: `${output}/review-${width}.png`, fullPage: false });
      await review.getByRole('button', { name: 'Keep editing' }).click();
      assert.equal(await form.getByRole('checkbox', { name: 'View leads', exact: true }).isChecked(), false);

      await form.getByRole('button', { name: 'Save role', exact: true }).click();
      review = page.getByRole('dialog', { name: 'Save changes to Sales?', exact: true });
      f.failSave();
      await review.getByRole('button', { name: 'Save changes', exact: true }).click();
      await form.getByText('Role changed. Review and try again.', { exact: true }).waitFor();
      assert.equal(f.writes.length, 0);
      await form.getByRole('button', { name: 'Save role', exact: true }).click();
      await page.getByRole('dialog', { name: 'Save changes to Sales?', exact: true }).getByRole('button', { name: 'Save changes', exact: true }).click();
      await page.getByRole('button', { name: /^Sales revised Sees/ }).waitFor();
      assert.equal(f.writes.length, 1);
      assert.deepEqual(f.writes[0].permissions, []);
      assert.equal(f.writes[0].code, 'SALES');
      assert.deepEqual(f.errors, []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await f.context.close();
    }

    const f = await setup(browser, 1440, false);
    await f.page.getByRole('button', { name: /^Sales Sees/ }).click();
    assert.equal(await f.page.getByRole('button', { name: 'Edit role', exact: true }).count(), 0, 'delegated managers cannot edit built-ins');
    await f.page.getByRole('button', { name: 'Copy to a new role', exact: true }).waitFor();
    await f.page.getByRole('button', { name: 'Back', exact: true }).click();
    await f.page.getByRole('button', { name: /^Custom Sees/ }).click();
    await f.page.getByRole('button', { name: 'Edit role', exact: true }).waitFor();
    await f.page.getByRole('button', { name: 'Delete', exact: true }).waitFor();
    assert.deepEqual(f.errors, []);
    await f.context.close();
    console.log('PASS: protected admin, built-in edit restrictions, desktop/mobile impact confirmation, cancel, failed lookup/save recovery and successful save.');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
