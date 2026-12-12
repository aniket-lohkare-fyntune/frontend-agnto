const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BROCORE_WEB_TEST_URL || 'http://127.0.0.1:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-renewals-qa';
fs.mkdirSync(output, { recursive: true });
const iso = (days) => new Date(Date.now() + days * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const baseItem = {
  id: 'item-1', policyId: 'policy-1', policyNumber: 'HLTH-1001', lob: 'HEALTH', insurerId: 'insurer-1', insurerName: 'Example Health',
  productName: 'Optima', customerPartyId: 'party-1', customerName: 'Asha Rao', customerMobile: '9000000000', component: 'POLICY',
  expiresOn: iso(5), assigneeUserId: 'user', assigneeName: 'Renewal Agent', workState: 'WAITING_CUSTOMER',
  nextAction: 'Send renewal quote', followUpOn: iso(2), version: 0,
};
const carItem = { ...baseItem, workState: 'OPEN', nextAction: undefined, followUpOn: undefined, id: 'item-2', policyId: 'policy-2', policyNumber: 'CAR-2002', lob: 'PRIVATE_CAR', insurerId: 'insurer-2', insurerName: 'Example Motor', customerName: 'Ravi Kumar', component: 'OWN_DAMAGE', expiresOn: iso(-3), assigneeUserId: undefined, assigneeName: undefined };

async function setup(browser, width = 1440, timezoneId, cancelled = false) {
  const successor = cancelled ? { cancelledSuccessor: { policyId: 'policy-9', policyNumber: 'P002', reasonCode: 'CHEQUE_BOUNCED', reasonLabel: 'Cheque bounced', effectiveOn: iso(-1) } } : {};
  const context = await browser.newContext({ viewport: { width, height: 950 }, timezoneId });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
  let item = { ...baseItem, ...successor, events: [{ kind: 'CREATED', workState: 'OPEN', occurredAt: new Date().toISOString() }], proposals: [], otherOpenItems: [], coverEndsOn: baseItem.expiresOn, renewalWindowDays: 60 };
  const writes = [];
  const listQueries = [];
  let stale = false;
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/api/v1', '');
    let body = [], status = 200;
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'tenant', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Renewal Agent', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'tenant', tenantCode: 'example', tenantName: 'Example Broker', product: 'BROKER', permissions: ['policy:read', 'renewal:work', 'renewal:assign', 'case:create', 'case:book'], capabilities: [], features: {} };
    else if (path === '/insurance-companies') body = [
      { id: 'insurer-1', name: 'Example Health', code: 'HEALTH', category: 'HEALTH', status: 'ACTIVE' },
      { id: 'insurer-2', name: 'Example Motor', code: 'MOTOR', category: 'GENERAL', status: 'ACTIVE' },
    ];
    else if (path === '/reference-data') body = { version: 'test', lists: {
      lobs: [{ code: 'HEALTH', label: 'Health', constraints: { group: 'HEALTH', enabled: true, casesEnabled: true, insurerCategories: [], businessTypes: ['NEW'], planTypes: [] } },
             { code: 'PRIVATE_CAR', label: 'Private car', constraints: { group: 'MOTOR', enabled: true, casesEnabled: true, insurerCategories: [], businessTypes: ['NEW'], planTypes: [] } }],
      lobGroups: [{ code: 'HEALTH', label: 'Health', constraints: {} }, { code: 'MOTOR', label: 'Motor', constraints: {} }] } };
    else if (path === '/renewal-items/summary') body = { overdueCount: 1, dueIn7Count: 1, dueIn30Count: 1, followUpDueCount: 0, unassignedCount: 1, missingExpiryCount: 2 };
    else if (path === '/renewal-items') {
      listQueries.push(Object.fromEntries(url.searchParams.entries()));
      const bucket = url.searchParams.get('bucket'), who = url.searchParams.get('assignee');
      let rows = [{ ...baseItem, ...successor, workState: item.workState, nextAction: item.nextAction }, carItem];
      if (bucket === 'OVERDUE') rows = [carItem];
      if (who === 'unassigned') rows = [carItem];
      const insurerId = url.searchParams.get('insurerId');
      if (insurerId) rows = rows.filter(row => row.insurerId === insurerId);
      const expiresFrom = url.searchParams.get('expiresFrom');
      const expiresTo = url.searchParams.get('expiresTo');
      if (expiresFrom) rows = rows.filter(row => row.expiresOn >= expiresFrom);
      if (expiresTo) rows = rows.filter(row => row.expiresOn <= expiresTo);
      body = { content: rows, page: 0, size: 25, totalElements: rows.length, totalPages: 1 };
    } else if (path === '/renewal-items/item-1') {
      if (req.method() === 'PATCH') {
        const sent = req.postDataJSON(); writes.push(sent);
        if (stale) { stale = false; status = 409; body = { code: 'CONCURRENT_MODIFICATION', detail: 'Changed meanwhile.' }; }
        else { item = { ...item, ...sent, version: item.version + 1, events: [...item.events, { kind: 'UPDATED', workState: sent.workState, note: sent.note, actorName: 'Renewal Agent', occurredAt: new Date().toISOString() }] }; body = item; }
      } else body = item;
    } else if (path === '/renewal-items/item-1/close') {
      const sent = req.postDataJSON(); writes.push(sent);
      item = { ...item, workState: 'CLOSED', outcome: sent.outcome, lostReasonCode: sent.lostReasonCode, version: item.version + 1, events: [...item.events, { kind: 'CLOSED', workState: 'CLOSED', outcome: sent.outcome, actorName: 'Renewal Agent', occurredAt: new Date().toISOString() }] };
      body = item;
    } else if (path === '/options/RENEWAL_LOST_REASON') body = { items: [{ value: 'PREMIUM_TOO_HIGH', label: 'Premium too high' }, { value: 'OTHER', label: 'Other' }] };
    else if (path === '/renewal-items/item-1/prefill') body = { renewalItemId: 'item-1', lob: 'HEALTH', proposerPartyId: 'party-1', proposerName: 'Asha Rao', insurerId: 'insurer', productId: 'product', planTypeCode: 'INDIVIDUAL', businessType: 'RENEWAL', sections: { PREVIOUS_POLICY: { values: { previous_policy_number: 'HLTH-1001' } } }, skipped: [], warnings: cancelled ? ['Gap in cover from 1 Jan to 5 Jan (motor may need an inspection)'] : [] };
    else if (path === '/renewal-items/item-1/proposals') { writes.push({ proposal: req.postDataJSON(), key: req.headers()['idempotency-key'] }); status = 201; body = { id: 'case-9', caseReference: 'C-9', stage: 'PROPOSAL_IN_PROGRESS' }; }
    else if (path === '/renewal-items/item-1/assignee-options') body = [{ id: 'user-2', fullName: 'Otto Ops' }];
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { context, page, errors, writes, listQueries, stale: () => { stale = true; } };
}

async function select(page, label, option) {
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(label) }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    let s = await setup(browser); let { page } = s;
    await page.goto(base + '/renewals');
    await page.getByRole('heading', { name: 'Renewals', exact: true }).waitFor();
    await page.locator('table').getByText('Asha Rao').waitFor();
    await page.locator('table').getByText('Own damage', { exact: false }).waitFor();
    await page.getByText(/2 issued policies have no expiry date/).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Performance ›', exact: true }).count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Call Asha Rao' }).first().getAttribute('href'), 'tel:9000000000');
    await page.screenshot({ path: output + '/desktop.png' });
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('combobox', { name: 'Insurance company' }).fill('Example Health');
    await page.getByRole('option', { name: 'Example Health', exact: true }).click();
    const insurerList = page.waitForResponse(response => {
      const requestUrl = new URL(response.url());
      return requestUrl.pathname.endsWith('/renewal-items') && requestUrl.searchParams.get('insurerId') === 'insurer-1';
    });
    await page.getByRole('button', { name: 'Show renewals' }).click();
    await insurerList;
    await page.locator('table').getByText('Asha Rao').waitFor();
    await page.locator('table').getByText('Ravi Kumar').waitFor({ state: 'detached' });
    assert.equal(new URL(page.url()).searchParams.get('insurerId'), 'insurer-1');
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('dialog', { name: 'Filter renewals' }).getByRole('button', { name: 'Clear all' }).click();
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('heading', { name: 'Filter renewals' }).waitFor();
    await page.getByRole('combobox', { name: 'LOB' }).fill('Health');
    await page.getByRole('option', { name: 'Health', exact: true }).click();
    await select(page, 'Policy status', 'Grace');
    await select(page, 'Assigned to', 'Unassigned');
    await select(page, 'Renewal status', 'Next 7 Days');
    await page.getByLabel('Renewal start date from').fill(iso(0));
    await page.getByLabel('Renewal end date to').fill(iso(7));
    const filteredList = page.waitForResponse(response => {
      const requestUrl = new URL(response.url());
      return requestUrl.pathname.endsWith('/renewal-items') && requestUrl.searchParams.get('lob') === 'HEALTH';
    });
    await page.getByRole('button', { name: 'Show renewals' }).click();
    await filteredList;
    const filters = new URL(page.url()).searchParams;
    assert.equal(filters.get('lob'), 'HEALTH');
    assert.equal(filters.get('policyStatus'), 'GRACE');
    assert.equal(filters.get('who'), 'unassigned');
    assert.equal(filters.get('bucket'), 'DUE_7');
    assert.equal(filters.get('expiresFrom'), iso(0));
    assert.equal(filters.get('expiresTo'), iso(7));
    const appliedQuery = s.listQueries.at(-1);
    assert.equal(appliedQuery.lob, 'HEALTH');
    assert.equal(appliedQuery.policyStatus, 'GRACE');
    assert.equal(appliedQuery.assignee, 'unassigned');
    assert.equal(appliedQuery.bucket, 'DUE_7');
    assert.equal(appliedQuery.expiresFrom, iso(0));
    assert.equal(appliedQuery.expiresTo, iso(7));

    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('dialog', { name: 'Filter renewals' }).getByRole('button', { name: 'Clear all' }).click();
    assert.equal(new URL(page.url()).searchParams.has('lob'), false);
    assert.equal(new URL(page.url()).searchParams.has('bucket'), false);

    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByLabel('Renewal start date from').fill(iso(0));
    const fromOnlyResponse = page.waitForResponse(response => {
      const requestUrl = new URL(response.url());
      return requestUrl.pathname.endsWith('/renewal-items')
        && requestUrl.searchParams.get('expiresFrom') === iso(0)
        && !requestUrl.searchParams.has('expiresTo');
    });
    await page.getByRole('button', { name: 'Show renewals' }).click();
    await fromOnlyResponse;
    await page.locator('table').getByText('Asha Rao').waitFor();
    await page.locator('table').getByText('Ravi Kumar').waitFor({ state: 'detached' });
    assert.equal(s.listQueries.at(-1).expiresFrom, iso(0));

    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByLabel('Renewal start date from').fill('');
    await page.getByLabel('Renewal end date to').fill(iso(0));
    const toOnlyResponse = page.waitForResponse(response => {
      const requestUrl = new URL(response.url());
      return requestUrl.pathname.endsWith('/renewal-items')
        && requestUrl.searchParams.get('expiresTo') === iso(0)
        && !requestUrl.searchParams.has('expiresFrom');
    });
    await page.getByRole('button', { name: 'Show renewals' }).click();
    await toOnlyResponse;
    await page.locator('table').getByText('Ravi Kumar').waitFor();
    await page.locator('table').getByText('Asha Rao').waitFor({ state: 'detached' });
    assert.equal(s.listQueries.at(-1).expiresTo, iso(0));

    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByLabel('Renewal start date from').fill(iso(0));
    await page.getByLabel('Renewal end date to').fill(iso(6));
    const dateRangeResponse = page.waitForResponse(response => {
      const requestUrl = new URL(response.url());
      return requestUrl.pathname.endsWith('/renewal-items')
        && requestUrl.searchParams.get('expiresFrom') === iso(0)
        && requestUrl.searchParams.get('expiresTo') === iso(6);
    });
    await page.getByRole('button', { name: 'Show renewals' }).click();
    await dateRangeResponse;
    await page.locator('table').getByText('Asha Rao').waitFor();
    await page.locator('table').getByText('Ravi Kumar').waitFor({ state: 'detached' });
    assert.equal(s.listQueries.at(-1).expiresFrom, iso(0));
    assert.equal(s.listQueries.at(-1).expiresTo, iso(6));

    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('dialog', { name: 'Filter renewals' }).getByRole('button', { name: 'Clear all' }).click();
    await page.getByRole('button', { name: 'Filters' }).click();
    await select(page, 'Renewal status', 'Expired');
    await page.getByRole('button', { name: 'Show renewals' }).click();
    await page.locator('table').getByText('Ravi Kumar').waitFor();
    await page.locator('table').getByText('Asha Rao').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Filters' }).click();
    await select(page, 'Renewal status', 'All Open');
    await page.getByRole('button', { name: 'Show renewals' }).click();
    await page.locator('table').getByText('Asha Rao').waitFor();

    // The row menu and detail drawer offer the remaining actions.
    await page.getByRole('button', { name: 'Actions for Asha Rao', exact: true }).click();
    const rowMenu = page.getByRole('menu');
    await rowMenu.getByRole('menuitem', { name: 'Add Remark' }).waitFor();
    assert.equal(await rowMenu.getByRole('menuitem', { name: 'Update next step' }).count(), 0);
    await page.keyboard.press('Escape');
    await rowMenu.waitFor({ state: 'hidden' });

    await page.locator('table').getByRole('link', { name: 'Asha Rao', exact: true }).click();
    await page.getByRole('heading', { name: 'Renewal · Asha Rao' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Update next step' }).count(), 0);

    // An action sheet replaces the drawer, and Cancel brings the drawer back.
    await page.getByRole('button', { name: 'Assign', exact: true }).click();
    await page.getByRole('heading', { name: 'Assign renewal' }).waitFor();
    assert.equal(await page.getByRole('dialog').count(), 1);
    assert.equal(await page.getByRole('heading', { name: 'Renewal · Asha Rao' }).count(), 0);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('heading', { name: 'Renewal · Asha Rao' }).waitFor();

    await page.getByRole('button', { name: 'Add Remark' }).click();
    await page.getByRole('button', { name: 'Add Remark', exact: true }).last().click();
    await page.getByText('Write a remark').waitFor();
    await page.getByRole('textbox', { name: /Remark/ }).fill('Customer wants a higher sum insured');
    s.stale();
    await page.getByRole('button', { name: 'Add Remark', exact: true }).last().click();
    await page.getByText(/changed while you were here/).waitFor();
    await page.getByRole('button', { name: 'Add Remark', exact: true }).last().click();
    await page.getByText('Remark added').waitFor();
    assert.equal(s.writes.at(-1).note, 'Customer wants a higher sum insured');
    assert.equal(s.writes.at(-1).workState, 'WAITING_CUSTOMER');
    assert.equal(s.writes.at(-1).nextAction, baseItem.nextAction);
    assert.equal(s.writes.at(-1).followUpOn, baseItem.followUpOn);
    await page.getByText('Customer wants a higher sum insured').first().waitFor();

    await page.getByRole('button', { name: 'Record outcome' }).click();
    await select(page, 'Outcome', 'Customer declined');
    await select(page, 'Why it was lost', 'Other');
    await page.getByRole('button', { name: 'Close renewal' }).click();
    await page.getByText('Add a note').waitFor();
    await page.getByRole('textbox', { name: /Note/ }).fill('Moved abroad');
    await page.getByRole('button', { name: 'Close renewal' }).click();
    await page.getByText('Closed: Customer declined').waitFor();
    assert.equal(s.writes.at(-1).outcome, 'CUSTOMER_DECLINED');
    assert.equal(s.writes.at(-1).lostReasonCode, 'OTHER');
    await page.getByRole('button', { name: 'Reopen' }).waitFor();
    await page.screenshot({ path: output + '/detail.png' });
    assert.deepEqual(s.errors, []);
    await s.context.close();

    s = await setup(browser, 1440, 'America/Los_Angeles'); page = s.page;
    await page.goto(base + '/renewals?expiresFrom=2026-02-30&expiresTo=2026-12-04');
    await page.getByRole('button', { name: 'Remove Renewal end filter: 4 Dec 2026', exact: true }).waitFor({ timeout: 8000 });
    assert.equal(s.listQueries.at(-1).expiresFrom, undefined);
    assert.equal(s.listQueries.at(-1).expiresTo, '2026-12-04');

    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByLabel('Renewal end date to').fill('2026-12-31');
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: 'Filter renewals' }).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Filters' }).click();
    assert.equal(await page.getByLabel('Renewal end date to').inputValue(), '2026-12-04');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Remove Renewal end filter: 4 Dec 2026', exact: true }).click();
    assert.equal(new URL(page.url()).searchParams.has('expiresTo'), false);
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // Renewing: a proposal on the same product, or the booking sheet prefilled.
    s = await setup(browser); page = s.page;
    await page.goto(base + '/renewals/item-1');
    await page.getByRole('button', { name: 'Start renewal proposal' }).click();
    await page.waitForURL(/\/cases\/case-9/);
    assert.deepEqual(s.errors, []);
    assert.equal(s.writes.at(-1).proposal.productId, 'product');
    assert.ok(s.writes.at(-1).key);
    await page.goto(base + '/renewals/item-1');
    await page.getByRole('button', { name: 'Book renewed policy' }).click();
    await page.getByRole('heading', { name: 'Book renewed policy' }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/policies');
    await s.context.close();

    // A renewal cancelled from its start reopened the item: a note in the list, "Renew again" in the sheet.
    s = await setup(browser, 1440, undefined, true); page = s.page;
    await page.goto(base + '/renewals');
    await page.locator('table').getByText('Renewal P002 cancelled (cheque bounced)').waitFor();
    await page.goto(base + '/renewals/item-1');
    await page.getByRole('button', { name: 'Renew again', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Start renewal proposal' }).count(), 0);
    await page.getByRole('button', { name: 'Renew again (book policy)' }).waitFor();
    await page.getByText(/Gap in cover from 1 Jan/).waitFor();
    assert.equal(await page.getByRole('link', { name: 'P002' }).getAttribute('href'), '/policies/policy-9');
    await page.getByText(/Other option: open/).waitFor();
    await page.getByRole('button', { name: 'Renew again', exact: true }).click();
    await page.waitForURL(/\/cases\/case-9/);
    assert.deepEqual(s.errors, []);
    await s.context.close();

    s = await setup(browser, 390); page = s.page;
    await page.goto(base + '/renewals');
    await page.locator('ul').getByText('Asha Rao').first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await page.screenshot({ path: output + '/phone.png' });
    await page.locator('ul').getByRole('link', { name: /HLTH-1001/ }).first().click();
    await page.getByRole('button', { name: 'Assign', exact: true }).waitFor();
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await page.screenshot({ path: output + '/phone-detail.png', animations: 'disabled' });
    assert.deepEqual(s.errors, []);
    await s.context.close();
    console.log('renewals browser checks passed');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
