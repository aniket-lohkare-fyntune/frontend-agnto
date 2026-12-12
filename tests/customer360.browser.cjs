const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BROCORE_WEB_TEST_URL || 'http://127.0.0.1:5191';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-customer360-qa';
fs.mkdirSync(output, { recursive: true });
const owner = { id: 'parent', type: 'PERSON', displayName: 'Asha Rao', firstName: 'Asha', lastName: 'Rao', mobile: '9000000001', email: 'asha@example.test', panOnFile: false, verified: false, possibleDuplicate: true, addresses: [], version: 1, leads: [{ id: 'lead', lob: 'HEALTH', stage: 'NEW' }] };
const child = { ...owner, id: 'child', displayName: 'Aarav Rao', firstName: 'Aarav', mobile: undefined, email: undefined, possibleDuplicate: false, leads: [] };
const duplicate = { ...owner, id: 'duplicate', displayName: 'Asha R', firstName: 'Asha', lastName: 'R', email: 'asha.r@example.test' };
const policy = { id: 'policy', policyNumber: 'HEALTH-1001', caseReference: 'P-1', stage: 'ISSUED', lob: 'HEALTH', insurerName: 'Example Health', productName: 'Family Protect', proposerPartyId: 'parent', coverStartsOn: '2026-01-01', coverEndsOn: '2026-12-31', listStatus: 'IN_FORCE' };
const paidDue = { id: 'paid-due', instalmentNumber: 1, dueOn: '2026-03-31', amount: 1250.25, paidAmount: 1250.25, outstandingAmount: 0, status: 'SETTLED' };
const openDue = { id: 'open-due', instalmentNumber: 2, dueOn: '2026-04-01', amount: 750, paidAmount: 0, outstandingAmount: 750, status: 'PENDING' };
const receipt = (documentId, name) => ({ documentId, name, contentType: 'text/plain', size: 15 });
const received = {
  id: 'received', caseId: policy.id, direction: 'DIRECT_TO_INSURER', paymentModeLabel: 'Cheque', bounceable: true,
  amount: paidDue.amount, currency: 'INR', paidOn: '2026-03-31', payerName: 'Asha Rao', status: 'RECEIVED',
  allocations: [{ premiumDueId: paidDue.id, instalmentNumber: 1, amount: paidDue.amount }],
  documents: [receipt('receipt-1', 'March receipt.txt'), receipt('receipt-2', 'Bank slip.txt')], recordedAt: '2026-03-31T09:00:00Z',
};
const reversed = { ...received, id: 'reversed', status: 'REVERSED', payerName: 'Historic payer', allocations: [],
  documents: [receipt('old-receipt', 'Reversed receipt.txt')],
  reversal: { adjustmentId: 'bounce', note: 'Insufficient funds', effectiveAt: '2026-03-31T10:00:00Z' } };
const pageOf = (content, page = 0) => ({ content, page, size: 25, totalElements: content.length, totalPages: content.length ? 1 : 0 });

async function setup(browser, width = 1440, writable = true) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  const page = await context.newPage(), errors = [], writes = [], paymentReads = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/status of (409|503)/.test(message.text())) errors.push(message.text()); });
  let failRead = false, failMerge = false, suggested = true, linked = true;
  await page.route('**/api/v1/**', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname.replace('/api/v1', '');
    let body = [], status = 200;
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'tenant', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Customer Operator', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'tenant', tenantCode: 'example', tenantName: 'Example Broker', product: 'BROKER', permissions: ['lead:read', 'policy:read', 'case:read', ...(writable ? ['party:update', 'party:merge', 'payment:record'] : [])], capabilities: [], features: {} };
    else if (path === '/reference-data') body = { version: 'test', lists: { lobs: [{ code: 'HEALTH', label: 'Health', constraints: { group: 'HEALTH', enabled: true, casesEnabled: true } }], partyTypes: [{ code: 'PERSON', label: 'Person' }, { code: 'ORGANISATION', label: 'Organisation' }] } };
    else if (path === '/customers') {
      if (failRead) { status = 503; body = { detail: 'Customer search is unavailable.' }; }
      // A search also reaches the duplicate, as the relationship picker's customer search does.
      else body = pageOf([owner, child, ...(url.searchParams.get('q') ? [duplicate] : [])].filter(p => (!url.searchParams.get('type') || p.type === url.searchParams.get('type')) && (!url.searchParams.get('q') || p.displayName.toLowerCase().includes(url.searchParams.get('q').toLowerCase()))));
    } else if (path === '/parties/search') body = pageOf([owner, child, duplicate].filter(p => !url.searchParams.get('q') || p.displayName.toLowerCase().includes(url.searchParams.get('q').toLowerCase())));
    else if (path.endsWith('/overview')) { const customer = path.includes('/child/') ? child : owner; body = { customer, policyCount: 1, renewalCount: 0, upcomingRenewals: [] }; }
    else if (/\/customers\/[^/]+\/policies$/.test(path)) {
      const { searchParams } = url;
      const matches = (!searchParams.has('lob') || searchParams.get('lob') === policy.lob)
        && (!searchParams.has('fy') || searchParams.get('fy') === '2025')
        && (!searchParams.has('status') || searchParams.get('status') === 'IN_FORCE');
      body = pageOf(searchParams.get('otherRoles') === 'true' || !matches ? [] : [{ policy, roles: path.includes('/child/') ? ['INSURED'] : ['PROPOSER', 'INSURED'] }]);
    }
    else if (path === '/cases/policy/dues') { paymentReads.push(path); body = [paidDue, openDue]; }
    else if (path === '/cases/policy/payments') { paymentReads.push(path); body = [received, reversed]; }
    else if (path === '/documents/receipt-1/content') {
      assert.equal(request.headers().authorization, 'Bearer fixture');
      return route.fulfill({ status: 200, contentType: 'text/plain', body: 'Receipt fixture' });
    }
    else if (path.endsWith('/family')) body = { nodes: [{ customer: owner, canOpen: true }, ...(linked ? [{ customer: child, canOpen: true }] : [])], edges: linked ? [{ id: 'family-link', fromPartyId: 'parent', toPartyId: 'child', type: 'PARENT_OF' }] : [], page: 0, totalElements: linked ? 1 : 0, hasMore: false };
    else if (path.endsWith('/relationship-suggestions')) body = pageOf(suggested ? [{ insuredItemId: 'member', caseId: 'policy', reference: 'HEALTH-1001', phase: 'POLICY', proposerPartyId: 'parent', proposerName: 'Asha Rao', memberPartyId: 'child', memberName: 'Aarav Rao', relationCode: 'SON', relationLabel: 'Son', relation: 'CHILD', sourceVersion: 1, previouslyEnded: false }] : []);
    else if (path.includes('/relationship-suggestions/') && request.method() === 'POST') { writes.push({ path, body: request.postDataJSON() }); suggested = false; status = 204; body = undefined; }
    else if (path.endsWith('/proposals')) body = pageOf([]);
    else if (path === '/parties/match-candidates') body = pageOf([{ id: 'candidate', partyA: owner, partyB: duplicate, status: 'OPEN', matchedOn: ['MOBILE'], version: 1 }]);
    else if (path === '/parties/merge-preview') body = { primary: owner, other: duplicate, version: 'review-v1', fields: [{ key: 'firstName', primaryValue: 'Asha', otherValue: 'Asha', conflict: false, locked: false }, { key: 'lastName', primaryValue: 'Rao', otherValue: 'R', conflict: true, locked: false }], contacts: [{ id: 'mail-1', partyId: owner.id, type: 'EMAIL', value: owner.email, primary: true }, { id: 'mail-2', partyId: duplicate.id, type: 'EMAIL', value: duplicate.email, primary: true }], addresses: [], blockers: [], affectedRecords: { 'insurance_record.proposer_party_id': 2 }, endingRelationships: [] };
    else if (path === '/parties/merges') { writes.push({ path, body: request.postDataJSON(), key: request.headers()['idempotency-key'] }); if (failMerge) { status = 409; body = { detail: 'These records changed; refresh and review the merge again', code: 'MERGE_CONFLICT' }; } else body = { survivorId: 'parent', mergedId: 'duplicate', replayed: false }; }
    else if (path.includes('/relationships/') && request.method() === 'DELETE') { linked = false; status = 204; body = undefined; }
    else if (path.endsWith('/relationships') && request.method() === 'POST') { writes.push({ path, body: request.postDataJSON() }); body = { relationshipId: 'new-link', relation: 'SPOUSE', party: duplicate }; status = 201; }
    else if (path.startsWith('/parties/')) body = path.endsWith('/child') ? child : path.endsWith('/duplicate') ? duplicate : owner;
    await route.fulfill({ status, contentType: 'application/json', body: body === undefined ? undefined : JSON.stringify(body) });
  });
  return { page, context, errors, writes, paymentReads, failRead: value => { failRead = value; }, failMerge: value => { failMerge = value; } };
}
async function choose(page, name, option) { await page.getByRole('button', { name, exact: true }).click(); await page.getByRole('option', { name: option, exact: true }).click(); }
async function checkPortfolioPayments(state, checkReceipt) {
  const { page, paymentReads } = state;
  const button = page.getByRole('button', { name: 'View payments for HEALTH-1001' });
  await button.waitFor();
  assert.deepEqual(paymentReads, []);
  assert.equal(await button.evaluate(node => node.closest('a')), null);
  const customerPath = new URL(page.url()).pathname;
  await button.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Payments · HEALTH-1001' });
  const march = dialog.locator('summary').filter({ hasText: 'FY 2025-2026' });
  const april = dialog.locator('summary').filter({ hasText: 'FY 2026-2027' });
  await march.waitFor();
  assert.deepEqual([...paymentReads].sort(), ['/cases/policy/dues', '/cases/policy/payments']);
  assert.equal(await dialog.getByText(/Instalment 1 · due/).isVisible(), false);
  await march.click();
  const paidCard = dialog.getByRole('listitem').filter({ hasText: 'Instalment 1' });
  await paidCard.getByText('Paid', { exact: true }).waitFor();
  await paidCard.getByText('₹1,250.25', { exact: true }).waitFor();
  await paidCard.getByText('Paid by Asha Rao', { exact: true }).waitFor();
  assert.equal(await paidCard.getByRole('button', { name: /View doc/ }).count(), 2);
  assert.equal(await paidCard.evaluate(card => card.scrollWidth <= card.clientWidth), true);
  if (checkReceipt) {
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      paidCard.getByRole('button', { name: /View doc: March receipt/ }).click(),
    ]);
    await popup.waitForURL('blob:**');
    assert.equal(await popup.locator('body').innerText(), 'Receipt fixture');
    await popup.close();
  }
  await march.click();
  assert.equal(await paidCard.isVisible(), false);
  await april.click();
  await dialog.getByText(/Instalment 2 · due/).waitFor();
  await dialog.locator('summary').filter({ hasText: 'Payment history' }).click();
  await dialog.getByText(/Cheque bounced: Insufficient funds/).waitFor();
  assert.equal(await dialog.getByRole('button', { name: 'Reverse', exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('button', { name: 'Sync payments', exact: true }).count(), 0);
  await dialog.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(new URL(page.url()).pathname, customerPath);
}
(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    let state = await setup(browser), page = state.page;
    await page.goto(base + '/customers');
    await page.getByRole('heading', { name: 'Customers', exact: true }).waitFor();
    await page.getByRole('link', { name: /Asha Rao.*Individual/ }).click();
    await page.getByRole('heading', { name: 'Asha Rao', exact: true }).waitFor();
    assert.equal(await page.title(), 'Asha Rao — brocore');
    assert.equal(await page.locator('vite-error-overlay').count(), 0);
    await page.screenshot({ path: output + '/overview-desktop.png' });
    await page.getByRole('tab', { name: 'Policies', exact: true }).click();
    await page.getByRole('link', { name: 'HEALTH-1001', exact: true }).waitFor();
    await page.getByText('No nominee or appointee associations.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'HEALTH-1001', exact: true }).count(), 1);
    await page.getByRole('button', { name: 'In force', exact: true }).waitFor();
    const statusChips = page.getByRole('group', { name: 'Status', exact: true });
    assert.equal(await statusChips.getByRole('button', { name: 'All', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    let filterDialog = page.getByRole('dialog', { name: 'Filter policies' });
    await filterDialog.locator('#customer-policy-lob').click();
    await page.getByRole('option', { name: 'Health', exact: true }).click();
    await filterDialog.locator('#customer-policy-fy').fill('2025-26');
    await page.getByRole('option', { name: 'FY 2025-26', exact: true }).click();
    await filterDialog.getByRole('button', { name: 'Show policies', exact: true }).click();
    await filterDialog.waitFor({ state: 'hidden' });
    assert.equal(await page.getByRole('button', { name: 'Filters', exact: true }).getByText('2', { exact: true }).count(), 1);
    const filteredResponse = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === '/api/v1/customers/parent/policies'
        && url.searchParams.get('otherRoles') === 'false'
        && url.searchParams.get('lob') === 'HEALTH'
        && url.searchParams.get('fy') === '2025'
        && url.searchParams.get('status') === 'EXPIRED'
        && url.searchParams.get('page') === '0';
    });
    await statusChips.getByRole('button', { name: 'Expired', exact: true }).click();
    assert.equal((await filteredResponse).ok(), true);
    await page.getByText('No policies match the selected filters.', { exact: true }).first().waitFor();
    await statusChips.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('link', { name: 'HEALTH-1001', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    filterDialog = page.getByRole('dialog', { name: 'Filter policies' });
    assert.equal(await filterDialog.locator('#customer-policy-lob').inputValue(), 'Health');
    await filterDialog.getByRole('button', { name: 'Clear all', exact: true }).click();
    await filterDialog.waitFor({ state: 'hidden' });
    assert.equal(await page.getByRole('button', { name: 'Filters', exact: true }).getByText('2', { exact: true }).count(), 0);
    await page.getByRole('link', { name: 'HEALTH-1001', exact: true }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'HEALTH-1001', exact: true }).locator('xpath=..').getByText('In force', { exact: true }).count(), 1);
    await checkPortfolioPayments(state, true);
    await page.getByRole('tab', { name: 'Family & relationships' }).click();
    assert.equal(await page.getByRole('group', { name: 'Relationship view' }).getByRole('button', { name: 'List', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('columnheader', { name: 'Related customer' }).waitFor();
    await page.getByText('Parent of', { exact: true }).waitFor();
    await page.getByText('Showing 1 relationship', { exact: true }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Open profile for Aarav Rao' }).getAttribute('href'), '/customers/child');
    await page.getByRole('group', { name: 'Relationship view' }).getByRole('button', { name: 'Graph', exact: true }).click();
    await page.getByRole('button', { name: 'Aarav Rao, view policies' }).click();
    await page.getByRole('heading', { name: 'Aarav Rao’s policies' }).waitFor();
    await page.locator('section').filter({ has: page.getByRole('heading', { name: 'Aarav Rao’s policies' }) }).getByRole('link', { name: 'HEALTH-1001', exact: true }).waitFor();
    await page.screenshot({ path: output + '/family-desktop.png' });
    await page.getByRole('button', { name: 'Confirm relationship', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Add family relationship', exact: true }).click();
    await page.getByText('No missing relationships to review.', { exact: true }).waitFor();
    assert.equal(state.writes[0].body.accept, true);
    await page.getByRole('button', { name: 'Add relationship', exact: true }).click();
    await page.getByRole('combobox', { name: 'Customer to link' }).fill('Asha R');
    await page.getByRole('option', { name: /Asha R ·/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Add relationship', exact: true }).click();
    await page.getByText('Relationship added', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Merge customer', exact: true }).click();
    await page.getByRole('button', { name: 'Browse duplicate suggestions', exact: true }).click();
    await page.getByRole('button', { name: 'Compare this pair', exact: true }).click();
    await page.getByRole('button', { name: 'Compare customers', exact: true }).click();
    await page.getByText('Last name · Different values', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Review merge', exact: true }).click();
    await page.getByText('Enter a reason confirming why these records represent the same customer.', { exact: true }).waitFor();
    await page.getByLabel('Reason for merging', { exact: false }).fill('Same person, checked both records');
    await page.getByRole('radio', { name: 'Duplicate R', exact: true }).check();
    await choose(page, 'Primary email', 'asha.r@example.test · Duplicate');
    await page.screenshot({ path: output + '/merge-desktop.png' });
    state.failMerge(true);
    await page.getByRole('button', { name: 'Review merge', exact: true }).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Merge customers', exact: true }).click();
    await page.getByText('These records changed; refresh and review the merge again', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Reason for merging', { exact: false }).inputValue(), 'Same person, checked both records');
    state.failMerge(false);
    await page.getByRole('button', { name: 'Review merge', exact: true }).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Merge customers', exact: true }).click();
    await page.getByText('Customers merged', { exact: true }).waitFor();
    const merges = state.writes.filter(write => write.path === '/parties/merges');
    assert.equal(merges.length, 2); assert.equal(merges[0].key, merges[1].key); assert.equal(merges[1].body.sources.lastName, 'duplicate');
    assert.deepEqual(state.errors, []); await state.context.close();

    state = await setup(browser, 390, false); page = state.page;
    await page.goto(base + '/customers/parent');
    await page.getByRole('heading', { name: 'Asha Rao', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Merge customer', exact: true }).count(), 0);
    await page.getByRole('tab', { name: 'Policies', exact: true }).click();
    const mobileFilterButton = page.getByRole('button', { name: 'Filters', exact: true });
    const mobileFilterBounds = await mobileFilterButton.boundingBox();
    assert.ok(mobileFilterBounds && mobileFilterBounds.width >= 44 && mobileFilterBounds.height >= 44);
    await mobileFilterButton.click();
    filterDialog = page.getByRole('dialog', { name: 'Filter policies' });
    await filterDialog.locator('#customer-policy-fy').fill('2025-26');
    await page.getByRole('option', { name: 'FY 2025-26', exact: true }).click();
    const fyClearButton = filterDialog.getByRole('button', { name: 'Clear selection', exact: true });
    const fyClearBounds = await fyClearButton.boundingBox();
    assert.ok(fyClearBounds && fyClearBounds.width >= 44 && fyClearBounds.height >= 44);
    await fyClearButton.click();
    assert.equal(await filterDialog.locator('#customer-policy-fy').inputValue(), '');
    await filterDialog.getByRole('button', { name: 'Show policies', exact: true }).click();
    await mobileFilterButton.waitFor();
    assert.equal(await page.getByRole('group', { name: 'Relationship view' }).count(), 0);
    await checkPortfolioPayments(state, false);
    await page.getByRole('tab', { name: 'Family & relationships' }).click();
    await page.getByRole('button', { name: 'View Aarav Rao', exact: true }).click();
    await page.getByRole('heading', { name: 'Aarav Rao’s policies' }).waitFor();
    await page.locator('section').filter({ has: page.getByRole('heading', { name: 'Aarav Rao’s policies' }) }).getByRole('link', { name: 'HEALTH-1001', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Add relationship', exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: output + '/family-mobile.png' });
    await page.getByRole('tab', { name: 'Policies', exact: true }).focus(); await page.keyboard.press('ArrowRight');
    assert.equal(await page.getByRole('tab', { name: 'Family & relationships' }).getAttribute('aria-selected'), 'true');
    assert.deepEqual(state.errors, []); await state.context.close();

    state = await setup(browser); page = state.page;
    await page.goto(base + '/customers'); await page.getByRole('heading', { name: 'Customers', exact: true }).waitFor();
    await page.getByLabel('Search customers', { exact: true }).fill('Nobody');
    await page.getByText('No matching customers', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Clear customer search' }).click();
    await page.getByRole('link', { name: /Asha Rao.*Individual/ }).waitFor();
    assert.equal(new URL(page.url()).search, '');
    state.failRead(true); await page.reload(); await page.getByText('Customer search is unavailable.', { exact: false }).waitFor();
    state.failRead(false); await page.getByRole('button', { name: 'Try again', exact: true }).click(); await page.getByRole('link', { name: /Asha Rao.*Individual/ }).waitFor();
    assert.deepEqual(state.errors, []); await state.context.close();

    state = await setup(browser); page = state.page;
    await page.goto(base + '/dev/ui');
    await page.getByRole('radio', { name: 'Health', exact: true }).click();
    await page.getByRole('radio', { name: 'Long', exact: true }).click();
    await page.getByRole('combobox', { name: 'Reuse an existing customer', exact: true }).fill('Aarav');
    await page.getByRole('option', { name: 'Aarav Rao', exact: true }).click();
    await page.getByRole('button', { name: 'Show payload', exact: true }).click();
    const payload = JSON.parse(await page.locator('pre').last().textContent());
    assert.equal(payload.INSURED_MEMBER.items[0].partyId, 'child');
    assert.deepEqual(state.errors, []); await state.context.close();
    process.stdout.write('Customer 360 browser checks passed: directory, portfolio payments and receipts, family/member policies, suggestion review, linking, merge validation/conflict/retry, mobile, keyboard, permissions, empty/error recovery.\n');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
