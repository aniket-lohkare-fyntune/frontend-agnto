// Use the repository fixture workflow: browser control does not expose network mocking.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const baseUrl = process.env.BROCORE_TEST_URL || 'http://localhost:5173';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } });
      page.setDefaultTimeout(10000);
      const errors = []; let downloads = 0, writes = 0, directoryLookups = 0;
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/api/v1/**', async route => {
        const req = route.request(), path = new URL(req.url()).pathname.replace('/api/v1', '');
        let body = [], status = 200;
        if (path === '/auth/refresh') body = { accessToken: 'fixture', passwordChangeRequired: false };
        else if (path === '/me') body = { user: { id: 'admin', fullName: 'Admin', roles: ['TENANT_ADMIN'], status: 'ACTIVE' }, tenantId: 'tenant', tenantCode: 'tenant', tenantName: 'Tenant', product: 'BROCORE', businessEntitySetupRequired: false, permissions: ['user:read','user:manage','user:import','role:read'], capabilities: ['BULK_USER_IMPORT'] };
        else if (path === '/reference-data') body = { version: 'test', lists: {} };
        else if ((path === '/roles' || path === '/roles/assignable')) body = [{ id: 'sales', code: 'SALES', name: 'Sales', permissions: [], inheritsRoles: [] }];
        else if (path === '/users/imports/template.csv') {
          downloads++;
          if (downloads === 1) { status = 500; body = { detail: 'Download unavailable. Try again.' }; }
          else return route.fulfill({ contentType: 'text/csv', body: 'employee_code,full_name,email,mobile,role_codes,manager_employee_code\r\n' });
        } else if (path === '/users' && req.method() === 'POST') {
          writes++;
          const user = req.postDataJSON();
          const issues = [];
          if (user.email === 'taken@example.test') issues.push({ field: 'email', message: 'This email is already used by Email Owner.' });
          if (user.mobile === '9876543210') issues.push({ field: 'mobile', message: 'This mobile number is already used by Existing Member.' });
          if (issues.length) {
            status = 409;
            body = { code: issues[0].field === 'email' ? 'EMAIL_TAKEN' : 'MOBILE_TAKEN', errors: issues };
          } else {
            status = 422;
            body = { detail: 'Check your details', errors: [
              { field: 'fullName', message: 'Server name error' },
              { field: 'email', message: 'Server email error' },
            ] };
          }
        } else if (path === '/users' && req.method() === 'GET') {
          if (new URL(req.url()).searchParams.has('q')) directoryLookups++;
          body = { content: [], page: 0, totalPages: 0, totalElements: 0 };
        } else if (path === '/users/imports') body = { content: [], page: 0, totalPages: 0, totalElements: 0 };
        await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      });
      await page.goto(`${baseUrl}/users/import`);
      await page.getByRole('button', { name: 'Download CSV template' }).click();
      await page.getByText('Download unavailable. Try again.', { exact: true }).waitFor();
      const downloadEvent = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download CSV template' }).click();
      const download = await downloadEvent;
      assert.equal(download.suggestedFilename(), 'team-import-template.csv');
      assert.match(fs.readFileSync(await download.path(), 'utf8'), /^employee_code,full_name,/);
      assert.equal(await page.getByText('Download unavailable. Try again.', { exact: true }).count(), 0);
      await page.goto(`${baseUrl}/users`);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      const name = page.getByLabel('Full name', { exact: false });
      const submit = page.getByRole('button', { name: 'Add and send invite', exact: true });
      for (const invalid of ['', 'Ab', 'Name123', '---']) {
        await name.fill(invalid); await submit.click();
        await page.getByText(invalid ? "Enter a valid name (3–60 characters; letters, spaces, ., ' and - only)." : 'Please enter the full name.', { exact: true }).waitFor();
      }
      await name.fill('A'.repeat(61));
      assert.equal((await name.inputValue()).length, 60);
      assert.equal(writes, 0);
      await name.fill("Anne-Marie O'Connor");
      await page.getByLabel('Email', { exact: false }).fill('anne@example.test');
      await page.getByRole('checkbox', { name: /Sales/ }).check();
      await submit.click();
      await page.getByText('Server name error', { exact: true }).waitFor();
      await page.getByText('Server email error', { exact: true }).waitFor();
      assert.equal(writes, 1); assert.deepEqual(errors, []);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByLabel('Full name', { exact: false }).fill('Jamie New');
      const mobile = page.getByLabel('Mobile', { exact: true });
      await mobile.fill('9876543210');
      await page.getByRole('checkbox', { name: /Sales/ }).check();
      const sheetBody = page.locator('[role="dialog"] .overflow-y-auto').first();
      await sheetBody.evaluate(el => { el.style.height = '120px'; el.style.maxHeight = '120px'; el.scrollTop = el.scrollHeight; });
      await submit.click();
      const mobileError = 'This mobile number is already used by Existing Member.';
      await page.getByText(mobileError, { exact: true }).waitFor();
      assert.equal(await mobile.locator('xpath=..').getByText(mobileError, { exact: true }).count(), 1);
      assert.equal(await mobile.getAttribute('aria-invalid'), 'true');
      assert((await mobile.getAttribute('class')).includes('border-danger'));
      assert.equal(await mobile.evaluate(el => el === document.activeElement), true);
      assert(await mobile.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
      assert.equal(await page.getByText('Fix the highlighted fields and try again.', { exact: true }).count(), 0);
      assert.equal(writes, 2);
      assert.equal(await page.getByRole('dialog').count(), 1);

      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByLabel('Full name', { exact: false }).fill('Taylor New');
      const email = page.getByLabel('Email', { exact: true });
      await email.fill('taken@example.test');
      await mobile.fill('9876543210');
      await page.getByRole('checkbox', { name: /Sales/ }).check();
      const emailSheetBody = page.locator('[role="dialog"] .overflow-y-auto').first();
      await emailSheetBody.evaluate(el => { el.style.height = '120px'; el.style.maxHeight = '120px'; el.scrollTop = el.scrollHeight; });
      await submit.click();
      const emailError = 'This email is already used by Email Owner.';
      await page.getByText(emailError, { exact: true }).waitFor();
      assert.equal(await mobile.locator('xpath=..').getByText(mobileError, { exact: true }).count(), 1);
      assert.equal(await email.locator('xpath=..').getByText(emailError, { exact: true }).count(), 1);
      assert.equal(await email.getAttribute('aria-invalid'), 'true');
      assert((await email.getAttribute('class')).includes('border-danger'));
      assert.equal(await email.evaluate(el => el === document.activeElement), true);
      assert(await email.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
      assert.equal(await page.getByText('Fix the highlighted fields and try again.', { exact: true }).count(), 0);
      assert.equal(writes, 3);
      assert.equal(directoryLookups, 0);
      assert.deepEqual(errors, []);
      assert.equal(await page.getByRole('dialog').count(), 1);
      await page.close();
    }
    console.log('Team desktop/mobile browser checks passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
