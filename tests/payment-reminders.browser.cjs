const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BROCORE_WEB_TEST_URL || 'http://127.0.0.1:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-payment-reminders-qa';
fs.mkdirSync(output, { recursive: true });
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const due = { id: 'due-1', instalmentNumber: 2, dueOn: today, amount: 5000, outstandingAmount: 5000, paidAmount: 0, status: 'PENDING' };
const row = { dueId: due.id, caseId: 'policy-1', customerName: 'Asha Rao', customerMobile: '9000000000', policyNumber: 'LIFE-1001', insurerName: 'Example Life Insurance', lob: 'TERM', paymentFrequencyLabel: 'Monthly', dueOn: today, amount: 5000, outstandingAmount: 5000, status: 'DUE_TODAY' };
const graceEnds = new Date(Date.now() + 5 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const graceRow = { ...row, dueId: 'due-grace', customerName: 'Ravi Grace', policyNumber: 'HLTH-2002', lob: 'HEALTH', status: 'OVERDUE', graceEndsOn: graceEnds, graceStatus: 'WITHIN_GRACE' };
const field = (key, label, valueType = 'TEXT') => ({ key, label, valueType, editable: true, requiredOn: [], captureStage: 'PROPOSAL' });
const form = { lob: 'TERM', stage: 'QUICK_BOOKING', version: 'test', sections: [{ code: 'POLICY', label: 'Policy', ownerScope: 'RECORD', repeatable: false, fields: [field('policy_number', 'Policy number')] }] };
const product = { id: 'product', insurerId: 'insurer', insurerName: 'Example Life Insurance', insurerCategory: 'LIFE', lob: 'TERM', name: 'Term Protect', status: 'ACTIVE', certificateUnderMaster: false, planTypes: [], variants: [], versions: [{ id: 'version', uin: 'UIN-TERM', effectiveOn: '2000-01-01', current: true }], currentVersion: { id: 'version', uin: 'UIN-TERM', effectiveOn: '2000-01-01' } };
async function setup(browser, width = 1440, writable = true) {
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  const page = await context.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => { if (message.type() === 'error' && !message.text().includes('Failed to load resource')) errors.push(message.text()); });
  let paid = false, stale = false, failRead = false, failSave = false, writes = [], booking;
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/api/v1', '');
    let body = [], status = 200;
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'tenant', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Policy Operator', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'tenant', tenantCode: 'example', tenantName: 'Example Broker', product: 'BROKER', permissions: ['policy:read', 'case:book', ...(writable ? ['payment:record'] : [])], capabilities: [], features: {} };
    else if (path === '/reference-data') body = { version: 'test', lists: { lobs: [{ code: 'TERM', label: 'Term life', constraints: { group: 'LIFE', enabled: true, casesEnabled: true, insurerCategories: ['LIFE'], businessTypes: ['NEW'], planTypes: [] } }], lobGroups: [{ code: 'LIFE', label: 'Life', constraints: {} }], partyTypes: [{ code: 'PERSON', label: 'Person', constraints: {} }], businessTypes: [{ code: 'NEW', label: 'New', constraints: {} }] } };
    else if (path === '/payment-reminders/summary') body = { overdueCount: 0, overdueAmount: 0, dueTodayCount: paid ? 0 : 1, dueTodayAmount: paid ? 0 : 5000, nextWeekCount: 0, nextWeekAmount: 0, collectedCount: 1, collectedAmount: 5000, reversedCount: 2 };
    else if (path === '/payment-reminders') {
      if (failRead) { status = 503; body = { detail: 'Payment reminders are unavailable.' }; }
      else if (url.searchParams.get('status') === 'WITHIN_GRACE') body = { content: [graceRow], page: 0, size: 25, totalElements: 1, totalPages: 1 };
      else { const content = paid || url.searchParams.get('status') === 'OVERDUE' || (url.searchParams.get('q') && !row.customerName.toLowerCase().includes(url.searchParams.get('q').toLowerCase())) ? [] : [row]; body = { content, page: 0, size: 25, totalElements: content.length, totalPages: content.length }; }
    } else if (path === '/payment-modes') body = [{ code: 'UPI', label: 'UPI', instrumentRequired: false, bounceable: false }, { code: 'CHEQUE', label: 'Cheque', instrumentRequired: true, bounceable: true }, { code: 'DEMAND_DRAFT', label: 'Demand draft', instrumentRequired: true, bounceable: false }];
    else if (path.endsWith('/dues')) body = [paid || stale ? { ...due, status: 'SETTLED', paidAmount: 5000, outstandingAmount: 0 } : due];
    else if (path.endsWith('/dues/due-1/payments')) {
      writes.push({ body: req.postDataJSON(), key: req.headers()['idempotency-key'] });
      if (failSave) { status = 422; body = { detail: 'Payment could not be recorded.', errors: [{ field: 'externalReference', message: 'Check the reference' }] }; }
      else { paid = true; body = { caseId: 'policy-1', dues: [{ ...due, status: 'SETTLED', outstandingAmount: 0, paidAmount: 5000 }], payments: [], payment: { id: 'payment', amount: 5000 } }; }
    } else if (path === '/policies' && req.method() === 'POST') { booking = req.postDataJSON(); status = 422; body = { detail: 'Fixture validation reached the booking API.' }; }
    else if (path === '/policies') body = { content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 };
    else if (path === '/insurance-companies') body = [{ id: 'insurer', name: 'Example Life Insurance', category: 'LIFE', status: 'ACTIVE' }];
    else if (path === '/insurance-products/booking') body = [product];
    else if (path.startsWith('/forms/')) body = form;
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { context, page, errors, writes, booking: () => booking, failRead: v => failRead = v, failSave: v => failSave = v, stale: v => stale = v };
}
async function select(page, label, option) {
  await page.getByRole('button', { name: new RegExp(label) }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    let s = await setup(browser); let { page } = s;
    await page.goto(base + '/payments');
    // The old address redirects to Payments.
    await page.getByRole('heading', { name: 'Payments', exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/payments');
    await page.getByText(/collected in 1 payment$/).waitFor();
    assert.equal(await page.getByText('bounced or reversed', { exact: false }).count(), 0);
    await page.getByRole('group', { name: 'Due date' }).getByRole('button', { name: /^Today\s*1\b/ }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Call Asha Rao' }).first().getAttribute('href'), 'tel:9000000000');
    await page.getByText('Asha Rao', { exact: true }).first().waitFor();
    await page.screenshot({ path: output + '/desktop.png' });
    await page.getByRole('button', { name: /^Overdue\s*0/ }).click();
    await page.getByText('Nothing due in this view', { exact: true }).waitFor();
    // Grace: an overdue health installment still within its grace period.
    await page.getByRole('button', { name: 'Payment OverDue(Grace)', exact: true }).click();
    await page.getByText('Ravi Grace', { exact: true }).first().waitFor();
    await page.locator('table').getByText('Payment OverDue(Grace)', { exact: true }).waitFor();
    await page.locator('table').getByText(/Grace ends/).waitFor();
    await page.getByRole('button', { name: 'Custom dates' }).click();
    await page.getByLabel('Due from').fill(today); await page.getByLabel('Due through').fill(today);
    await page.getByText('Asha Rao', { exact: true }).first().waitFor();
    await page.getByRole('button', { name: 'Record payment', exact: true }).first().click();
    await page.getByRole('heading', { name: 'Record payment', exact: true }).waitFor();
    assert.equal(await page.getByText('Who was paid', { exact: true }).count(), 0);
    assert.equal(await page.getByText('Oldest dues first', { exact: true }).count(), 0);
    assert.equal(await page.getByRole('dialog').count(), 1);
    await select(page, 'Payment mode', 'Demand draft');
    await page.getByLabel('Demand draft date', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Cheque date', { exact: true }).count(), 0);
    await select(page, 'Payment mode', 'Cheque');
    await page.getByLabel('Cheque / draft number', { exact: false }).fill('123456');
    assert.equal(await page.getByLabel('Cheque date', { exact: true }).inputValue(), '');
    await page.getByLabel('Bank name', { exact: false }).fill('Example Bank');
    await page.getByLabel('Transaction reference', { exact: false }).fill('CHEQUE-123');
    s.failSave(true);
    await page.getByRole('button', { name: 'Record payment', exact: true }).last().click();
    await page.getByText('Payment could not be recorded.', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Transaction reference', { exact: false }).inputValue(), 'CHEQUE-123');
    s.failSave(false);
    await page.getByRole('button', { name: 'Record payment', exact: true }).last().click();
    await page.getByText('Nothing due in this view', { exact: true }).waitFor();
    assert.equal(s.writes.length, 2); assert.equal(s.writes[0].key, s.writes[1].key);
    assert.equal(s.writes[1].body.chequeDatedOn, undefined);
    assert.equal(s.writes[1].body.amount, undefined); assert.equal(s.writes[1].body.direction, undefined);
    assert.deepEqual(s.errors, []); await s.context.close();

    s = await setup(browser, 390); page = s.page;
    await page.goto(base + '/payments');
    await page.getByText('Asha Rao', { exact: true }).last().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: output + '/mobile.png' });
    await page.getByRole('button', { name: 'Record payment', exact: true }).last().click();
    await select(page, 'Payment mode', 'UPI');
    const reference = page.getByLabel('Transaction reference');
    await reference.fill('UPI-123');
    const referenceHint = page.getByText('Insurer UTR, receipt or transaction number.', { exact: true });
    await referenceHint.waitFor();
    const referenceHintId = await referenceHint.getAttribute('id');
    assert.ok(referenceHintId);
    assert.equal(await reference.getAttribute('aria-describedby'), referenceHintId);
    await page.screenshot({ path: output + '/mobile-payment.png' });
    assert.equal(await page.getByLabel('Cheque / draft number', { exact: false }).count(), 0);
    await page.keyboard.press('Escape');
    // Phone tabs: the most used destinations, "Create new" in the middle, the rest under More.
    const tabs = page.getByRole('navigation', { name: 'Main' }).last();
    await tabs.getByRole('button', { name: 'Create new' }).click();
    await page.getByRole('menuitem', { name: 'Book a policy' }).waitFor();
    assert.equal(await page.getByRole('menuitem', { name: 'New lead' }).count(), 0);
    await page.keyboard.press('Escape');
    await tabs.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(s.errors, []); await s.context.close();

    // Opened from a reminder that someone has paid since: say so instead of a dead form.
    s = await setup(browser); page = s.page;
    await page.goto(base + '/payments');
    await page.getByText('Asha Rao', { exact: true }).first().waitFor();
    s.stale(true);
    await page.getByRole('button', { name: 'Record payment', exact: true }).first().click();
    await page.getByText('This installment is already paid.', { exact: false }).waitFor();
    assert.equal(await page.getByLabel('Payment mode', { exact: false }).count(), 0);
    assert.deepEqual(s.errors, []); await s.context.close();

    // The sidebar fits at tablet and desktop widths without a sideways scroll, and collapses.
    for (const width of [768, 1280]) {
      s = await setup(browser, width); page = s.page;
      await page.goto(base + '/payments');
      // Cards below xl, a table from xl: whichever is on screen.
      await page.locator('text="Asha Rao" >> visible=true').first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.screenshot({ path: output + `/nav-${width}.png` });
      if (width === 1280) {
        await page.getByRole('button', { name: 'Collapse navigation' }).click();
        await page.getByRole('button', { name: 'Expand navigation' }).waitFor();
      }
      assert.deepEqual(s.errors, []); await s.context.close();
    }

    s = await setup(browser, 1440, false); page = s.page;
    await page.goto(base + '/payments');
    await page.getByText('Asha Rao', { exact: true }).first().waitFor();
    assert.equal(await page.getByRole('button', { name: 'Record payment', exact: true }).count(), 0);
    s.failRead(true); await page.getByRole('button', { name: 'Refresh payments' }).click();
    await page.getByText('Payment reminders are unavailable.', { exact: true }).waitFor();
    s.failRead(false); await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByText('Asha Rao', { exact: true }).first().waitFor();
    assert.deepEqual(s.errors, []); await s.context.close();

    s = await setup(browser); page = s.page;
    await page.goto(base + '/policies');
    await page.getByRole('button', { name: 'Book a policy', exact: true }).first().click();
    await page.getByRole('radio', { name: 'New customer', exact: true }).check();
    await page.getByLabel('First name', { exact: false }).fill('Asha');
    await page.getByLabel('Last name', { exact: false }).fill('Rao');
    await page.getByLabel('Mobile', { exact: false }).fill('9000000000');
    // SearchSelect is the canonical LOB chooser.
    await page.getByRole('combobox', { name: 'Line of business' }).fill('Term');
    await page.getByRole('option', { name: 'Term life', exact: true }).click();
    await page.getByRole('combobox', { name: /Insurer/ }).fill('Example');
    await page.getByRole('option', { name: /Example Life Insurance/ }).click();
    await page.getByRole('combobox', { name: /^Product/ }).fill('Term');
    await page.getByRole('option', { name: /Term Protect/ }).click();
    await select(page, 'Business type', 'New');
    await page.getByLabel('Policy number', { exact: false }).fill('LIFE-NEW');
    await select(page, 'Payment frequency', 'Monthly');
    await select(page, 'Premium payment term', 'Limited pay');
    await page.getByLabel('Payment term (years from policy inception)', { exact: false }).fill('10');
    await page.getByLabel('Premium per installment (including tax)', { exact: false }).fill('5000');
    await page.getByLabel('Current installment due date', { exact: false }).fill(today);
    await page.getByLabel('Next premium due date', { exact: false }).fill('2027-01-31');
    await select(page, 'Payment mode', 'UPI');
    await page.getByRole('checkbox').last().check();
    await page.screenshot({ path: output + '/booking-payment.png' });
    await page.getByRole('button', { name: 'Book policy', exact: true }).click();
    await page.getByText('Fixture validation reached the booking API.', { exact: true }).waitFor();
    assert.equal(s.booking().premiumSchedule.paymentTermYears, 10);
    assert.equal(Number(s.booking().premiumSchedule.instalmentPremium), 5000);
    assert.equal(s.booking().initialPayment.paymentModeCode, 'UPI');
    assert.equal(s.booking().initialPayment.direction, undefined);
    // No real booking is created by this browser fixture; backend integration tests cover persistence.
    assert.equal(await page.getByRole('heading', { name: 'Premium payment', exact: true }).count(), 1);
    assert.equal(await page.getByRole('heading', { name: 'How the current installment was paid', exact: true }).count(), 1);
    assert.equal(await page.getByText('Who was paid', { exact: true }).count(), 0);
    assert.deepEqual(s.errors, []); await s.context.close();
    console.log('Payments browser QA passed: redirect, summary, desktop/mobile, filters, call link, full-installment payment, retry, already-paid state, read-only permissions, error recovery, navigation and life booking fields.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
