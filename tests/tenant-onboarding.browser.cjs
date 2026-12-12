const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const baseUrl = process.env.BROCORE_WEB_TEST_URL || 'http://localhost:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-onboarding-qa';
fs.mkdirSync(output, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  let page;
  const submissions = [];
  try {
    page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    const errors = [], checkedCodes = [];
    let conflict, availabilityOffline = false;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/v1/**', async route => {
      const request = route.request(), url = new URL(request.url());
      const path = url.pathname.replace('/api/v1', '');
      let body = [], status = 200;
      if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'platform', passwordChangeRequired: false };
      else if (path === '/me') body = { user: { id: 'user', fullName: 'Platform Admin', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'platform', tenantCode: 'platform', tenantName: 'Platform', product: 'PLATFORM', permissions: ['tenant:read', 'tenant:onboard'], capabilities: [] };
      else if (path === '/reference-data') body = { version: 'test', lists: Object.fromEntries(Object.entries({
        tenantTypes: [['PLATFORM', 'Platform'], ['BROKER', 'Broker'], ['AGENCY', 'Agency'], ['INDIVIDUAL_AGENT', 'Individual agent']],
        products: [['BROCORE', 'Brocore'], ['AGENTO', 'Agento']],
        tenantStatuses: [['PENDING_ACTIVATION', 'Awaiting activation'], ['ACTIVE', 'Active'], ['SUSPENDED', 'Suspended']],
      }).map(([key, values]) => [key, values.map(([code, label]) => ({ code, label,
        constraints: key === 'products' ? { tenantTypes: code === 'BROCORE' ? ['BROKER'] : ['AGENCY', 'INDIVIDUAL_AGENT'] } : {} }))])) };
      else if (path.startsWith('/reference-data/pincodes/')) body = { pincode: '400001', city: 'Mumbai', stateCode: 'MH', state: 'Maharashtra' };
      else if (path === '/platform/tenants/code-availability') {
        const code = url.searchParams.get('code');
        checkedCodes.push(code);
        if (availabilityOffline) return route.abort('failed');
        if (code === 'slow-taken') await new Promise(resolve => setTimeout(resolve, 900));
        body = { available: code !== 'taken-code' && code !== 'slow-taken' };
      } else if (path === '/platform/tenants' && request.method() === 'POST') {
        submissions.push(request.postDataJSON());
        if (conflict) { status = 409; body = { code: conflict, detail: conflict === 'TENANT_CODE_TAKEN' ? 'Tenant code is already in use' : 'Email is already used by another tenant. Enter a different email.' }; }
        else body = { tenantId: 'created', code: submissions.at(-1).code, legalName: submissions.at(-1).legalName, status: 'PENDING_ACTIVATION', invitationSent: true, features: {}, invitationExpiresAt: '2026-11-07T12:00:00Z' };
      } else if (path === '/platform/tenants') body = { content: [], page: 0, size: 30, totalElements: 0, totalPages: 0 };
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto(baseUrl + '/platform/tenants');
    assert.equal(await page.title(), 'brocore');
    await page.getByRole('button', { name: 'Onboard tenant', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const code = dialog.getByLabel('Tenant code', { exact: false });
    const submit = page.getByRole('button', { name: 'Onboard and send link', exact: true });
    const legalName = dialog.getByLabel('Legal name', { exact: false });
    assert.equal(await legalName.getAttribute('maxlength'), '100');
    assert.equal(await code.getAttribute('maxlength'), '50');
    await legalName.fill('X'.repeat(101));
    assert.equal((await legalName.inputValue()).length, 100, 'legal name is capped at 100 characters');
    await code.fill('a'.repeat(51));
    assert.equal((await code.inputValue()).length, 50, 'tenant code is capped at 50 characters');
    await legalName.fill('AB');
    await submit.click();
    await dialog.getByText('Legal name must be at least 3 characters long.', { exact: true }).waitFor();
    assert.equal(await legalName.evaluate(el => el === document.activeElement), true);
    assert.equal(submissions.length, 0, 'short legal names never submit');
    await legalName.fill('Onboarding Agency');
    await code.fill('taken-code');
    await dialog.getByText('Tenant code is already in use. Choose a different code.', { exact: true }).waitFor();
    assert.equal(await code.getAttribute('aria-invalid'), 'true');
    assert.equal(await code.getAttribute('aria-describedby'), 'code-feedback');
    await page.screenshot({ path: output + '/duplicate-code-desktop.png' });

    // Cancel an older lookup and ignore its late duplicate result.
    const slowChecked = page.waitForRequest(request => request.url().includes('code-availability?code=slow-taken'));
    await code.fill('slow-taken');
    await slowChecked;
    const freeChecked = page.waitForResponse(response => response.url().includes('code-availability?code=free-code'));
    await code.fill('free-code');
    await freeChecked;
    await page.waitForTimeout(1000);
    assert.equal(await dialog.getByText('Tenant code is already in use. Choose a different code.', { exact: true }).count(), 0);
    await code.fill('bad!');
    await page.waitForTimeout(500);
    assert(!checkedCodes.includes('bad!'), 'invalid formats do not trigger lookups');
    await code.dispatchEvent('compositionstart');
    await code.fill('composition');
    await page.waitForTimeout(500);
    assert(!checkedCodes.includes('composition'), 'IME fragments do not trigger lookups');
    const compositionChecked = page.waitForResponse(response => response.url().includes('code-availability?code=composition'));
    await code.dispatchEvent('compositionend');
    await compositionChecked.catch(async error => {
      console.error('Composition lookup state:', { value: await code.inputValue(), checkedCodes });
      throw error;
    });

    await dialog.getByRole('button', { name: 'Kind of organisation', exact: false }).click();
    const listbox = page.getByRole('listbox');
    await listbox.waitFor();
    await page.keyboard.press('b');
    await page.keyboard.press('Enter');
    assert.match(await dialog.getByRole('button', { name: 'Kind of organisation', exact: false }).innerText(), /Broker/);
    await dialog.getByLabel('Address line 1', { exact: false }).fill('Test address');
    await dialog.getByLabel('Pincode', { exact: false }).fill('400001');
    await dialog.getByLabel('Full name', { exact: false }).fill('Test Owner');
    await dialog.getByRole('textbox', { name: /^Email/ }).fill('  OWNER@EXAMPLE.TEST  ');
    const mobile = dialog.getByLabel('Mobile', { exact: true });
    assert.equal(await mobile.getAttribute('maxlength'), '10');
    await mobile.fill('98765432101');
    assert.equal(await mobile.inputValue(), '9876543210', 'mobile input is capped at ten characters');
    for (const value of ['1234567890', '987654321', '+919876543210', 'abcdefghij']) {
      await mobile.fill(value);
      await submit.click();
      await dialog.getByText('Enter a 10-digit mobile number starting with 6–9', { exact: true }).waitFor();
      assert.equal(await mobile.evaluate(el => el === document.activeElement), true);
    }
    assert.equal(submissions.length, 0, 'invalid mobile never submits');
    await mobile.fill('9876543210');
    for (const value of ['ab', 'Abc', '-abc', 'abc-', 'bad!']) {
      await code.fill(value);
      await submit.click();
      await dialog.getByText('Use 3 to 50 small letters, numbers or hyphens. The code cannot start or end with a hyphen.', { exact: true }).waitFor();
      assert.equal(await code.evaluate(el => el === document.activeElement), true);
    }
    assert.equal(submissions.length, 0, 'invalid tenant code formats never submit');
    await code.fill('taken-code');
    await dialog.getByText('Tenant code is already in use. Choose a different code.', { exact: true }).waitFor();
    await submit.click();
    assert.equal(submissions.length, 0, 'a known duplicate code is blocked before submission');
    assert.equal(await code.evaluate(el => el === document.activeElement), true);
    await code.fill('race-code');
    conflict = 'TENANT_CODE_TAKEN';
    await submit.click();
    await dialog.getByText('Tenant code is already in use', { exact: true }).waitFor();
    assert.equal(await code.evaluate(el => el === document.activeElement), true);
    assert.equal(await dialog.getByLabel('Legal name', { exact: false }).inputValue(), 'Onboarding Agency');
    await code.fill('another-code');
    conflict = 'TENANT_EMAIL_TAKEN';
    await submit.click();
    await dialog.getByText('Email is already used by another tenant. Enter a different email.', { exact: true }).waitFor();
    const email = dialog.getByRole('textbox', { name: /^Email/ });
    assert.equal(await email.evaluate(el => el === document.activeElement), true);
    await page.setViewportSize({ width: 390, height: 844 });
    const kind = dialog.getByRole('button', { name: 'Kind of organisation', exact: false });
    await kind.click();
    await listbox.waitFor();
    await page.waitForFunction(() => {
      const trigger = document.getElementById('type'), popup = document.querySelector('[role="listbox"]');
      return trigger && popup && Math.abs(trigger.getBoundingClientRect().width - popup.getBoundingClientRect().width) <= 1;
    });
    const triggerBox = await kind.boundingBox(), popupBox = await listbox.boundingBox();
    assert(Math.abs(triggerBox.width - popupBox.width) <= 1, 'phone popup aligns to the trigger');
    await page.keyboard.press('Escape');
    await email.focus();
    await email.scrollIntoViewIfNeeded();
    await page.screenshot({ path: output + '/duplicate-email-mobile.png' });
    assert(await submit.isVisible(), 'pinned submit remains available on phones');
    await email.fill('new@example.test');
    await mobile.fill('');
    availabilityOffline = true;
    await code.fill('offline-code');
    await dialog.getByText('Availability could not be checked. We’ll check when you submit.', { exact: true }).waitFor();
    conflict = undefined;
    await submit.click();
    await page.getByRole('heading', { name: 'Onboarding Agency is onboarded', exact: true }).waitFor();
    assert.equal(submissions.at(-1).contactMobile, undefined, 'blank optional mobile is omitted');
    assert.equal(submissions.at(-1).contactEmail, 'new@example.test');
    assert.equal(submissions[0].contactEmail, 'OWNER@EXAMPLE.TEST', 'email is trimmed before submitting');
    assert.equal(errors.length, 0, errors.join('\n'));
    await page.screenshot({ path: output + '/onboarding-success-mobile.png' });
    console.log('PASS: legal name length, tenant code limits/format, debounce, stale/IME checks, mobile validation, submit conflicts/focus, preserved values, offline fallback and mobile success');
  } catch (error) {
    if (page) {
      console.error('Onboarding submissions at failure:', submissions);
      console.error('Onboarding state at failure:', await page.getByRole('dialog').innerText().catch(() => 'No dialog'));
      await page.screenshot({ path: output + '/failure.png' });
    }
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
