const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BROCORE_WEB_TEST_URL || 'http://127.0.0.1:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-reinstate-qa';
fs.mkdirSync(output, { recursive: true });
const iso = (days) => new Date(Date.now() + days * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const today = iso(0);
const pdf = Buffer.from('%PDF-1.4 letter');

const available = (extra = {}) => ({
  policyId: 'policy-c', version: 4, available: true, blockedBy: [], servicingRequestId: 'req-1', cancelledOn: iso(-5), windowEndsOn: iso(25),
  overdueAmount: 0, overdueDues: [], refundWillBeVoided: false, draftsToDiscard: [{ caseId: 'case-d', caseReference: 'C-77', action: 'DELETE' }],
  renewalImpact: 'HLTH-1 will show Renewed by P002',
  lastPayment: { paymentId: 'pay-1', paymentModeCode: 'UPI', paymentModeLabel: 'UPI', externalReference: 'UTR123', paidOn: iso(-30), amount: 12000 },
  ...extra,
});

function policy(reinstatement) {
  return {
    id: 'policy-c', caseReference: 'C-1', stage: 'CANCELLED', lob: 'HEALTH', version: 4,
    proposerName: 'Asha Rao', proposerPartyId: 'party-1', insurerName: 'Example Health', productName: 'Optima', planTypeCode: 'INDIVIDUAL',
    businessType: 'NEW', coverStartsOn: iso(-30), coverEndsOn: iso(335), documents: [], history: [], sections: {},
    timeline: [{ kind: 'STATUS', occurredAt: new Date().toISOString(), event: { id: 'e1', fromStage: 'ISSUED', toStage: 'CANCELLED', occurredAt: new Date().toISOString() } },
      { kind: 'RENEWAL', occurredAt: new Date().toISOString(), renewal: { direction: 'INTO', policyId: 'policy-p2', policyNumber: 'P002', statusLabel: 'Cancelled: Superseded' } }],
    allowedActions: [], requirements: [], insured: [], nominees: [], booked: true, premium: { components: [] }, policy: { policyNumber: 'HLTH-1', issuedOn: iso(-30) },
    servicing: { freeLookApplicable: false },
    cancellation: { reasonCode: 'CHEQUE_BOUNCED', reasonLabel: 'Cheque bounced', effectiveOn: iso(-5) },
    reinstatement,
  };
}

const payment = { id: 'pay-1', amount: 12000, status: 'REVERSED', bounceable: true, paymentModeCode: 'CHEQUE', paymentModeLabel: 'Cheque', paidOn: iso(-30), allocations: [], documents: [], recordedAt: new Date().toISOString(), reversal: { note: 'insufficient funds', effectiveAt: new Date().toISOString() } };

const listRow = (over) => ({ id: 'policy-c', caseReference: 'C-1', stage: 'CANCELLED', lob: 'HEALTH', policyNumber: 'HLTH-1', insurerId: 'i1', insurerName: 'Example Health', productId: 'p1', proposerPartyId: 'party-1', proposerName: 'Asha Rao', coverEndsOn: iso(335), renewable: false, ownerUserId: 'user', stageChangedAt: new Date().toISOString(), cancellationReasonLabel: 'Cheque bounced', reinstateUntil: iso(25), ...over });

async function setup(browser, reinstatement, width = 1440, posts = [], rows = []) {
  const state = { view: reinstatement, uploads: [], navigations: [] };
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const writes = [];
  page.on('framenavigated', f => { if (f === page.mainFrame()) state.navigations.push(f.url()); });
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/api/v1', '');
    let body = [], status = 200;
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'tenant', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Ops Person', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'tenant', tenantCode: 'example', tenantName: 'Example Broker', product: 'BROKER', permissions: ['policy:read', 'servicing:decide', 'payment:record'], capabilities: [], features: {} };
    else if (path === '/reference-data') body = { version: 'test', lists: { lobs: [{ code: 'HEALTH', label: 'Health', constraints: { group: 'HEALTH', enabled: true, casesEnabled: true, insurerCategories: [], businessTypes: ['NEW'], planTypes: [] } }], lobGroups: [{ code: 'HEALTH', label: 'Health', constraints: {} }] } };
    else if (path === '/policies/policy-c') body = policy(state.view);
    else if (path === '/policies/policy-c/reinstatement' && req.method() === 'GET') body = state.view;
    else if (path === '/policies/policy-c/reinstatement') {
      writes.push({ body: req.postDataJSON(), key: req.headers()['idempotency-key'] });
      const next = posts.shift();
      if (next) { status = next.status; body = next.body; } else { status = 201; body = { id: 'r1', policyId: 'policy-c', reinstatedOn: today, policyVersion: 5 }; }
    } else if (path === '/documents' && req.method() === 'POST') { state.uploads.push(req.postData() || ''); status = 201; body = { id: 'doc-1', name: 'letter.pdf', contentType: 'application/pdf', size: 15 }; }
    else if (path === '/cases/policy-c/payments') body = [payment];
    else if (path === '/cases/policy-c/dues') body = [{ id: 'due-1', instalmentNumber: 1, dueOn: iso(-10), amount: 1500, paidAmount: 0, outstandingAmount: 1500, status: 'PENDING' }];
    else if (path === '/policies/policy-c/servicing-requests') body = [];
    else if (path === '/policies') body = { content: rows, page: 0, size: 25, totalElements: rows.length, totalPages: 1 };
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { context, page, errors, writes, state };
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    // Overdue premium: the pending dialog, then the Premium tab with the bounced cheque shown as Failed.
    let s = await setup(browser, available({ overdueAmount: 1500, overdueDues: [{ dueId: 'due-1', instalmentNumber: 1, dueOn: iso(-10), outstandingAmount: 1500 }] }));
    let { page } = s;
    await page.goto(base + '/policies/policy-c');
    await page.getByText('Reason: Cheque bounced').waitFor();
    await page.getByRole('button', { name: 'Reinstate policy' }).click();
    await page.getByRole('heading', { name: 'Payment is pending' }).waitFor();
    await page.getByText(/overdue payment of ₹1,500 before you reinstate/).waitFor();
    assert.equal(s.writes.length, 0);
    await page.getByRole('button', { name: 'Go to payment' }).click();
    await page.getByRole('heading', { name: 'Dues' }).waitFor();
    await page.getByText('Failed', { exact: true }).waitFor();
    await page.getByText(/Cheque bounced: insufficient funds/).waitFor();
    assert.equal(await page.getByText('Reversed', { exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Record payment' }).isEnabled(), true);
    await page.getByRole('tab', { name: 'History' }).click();
    await page.getByText('Cancelled: Superseded').first().waitFor();
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // Nothing overdue: the sheet needs the letter; the body carries the version, date, letter and the Idempotency-Key.
    s = await setup(browser, available()); page = s.page;
    await page.goto(base + '/policies/policy-c?do=reinstate');
    await page.getByRole('heading', { name: 'Reinstate policy HLTH-1' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.has('do'), false);
    await page.getByText('Paid', { exact: true }).waitFor();
    await page.getByText(/UPI · ref UTR123/).waitFor();
    await page.getByText('Draft proposal C-77 will be discarded').waitFor();
    await page.getByText('HLTH-1 will show Renewed by P002').waitFor();
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByText('Upload the insurer’s approval letter').waitFor();
    assert.equal(s.writes.length, 0);
    // Moving the cover start moves the end by the same number of days.
    const end = await page.getByLabel('Cover end').inputValue();
    await page.getByLabel('Cover start').fill(iso(-28));
    assert.equal(await page.getByLabel('Cover end').inputValue(), new Date(Date.parse(end + 'T00:00:00Z') + 2 * 86400000).toISOString().slice(0, 10));
    await page.getByLabel('Cover start').fill(iso(-30));
    assert.equal(await page.getByLabel('Cover end').inputValue(), end);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByText('Policy reinstated').waitFor();
    assert.equal(s.writes.length, 1);
    assert.ok(s.writes[0].key);
    assert.equal(s.writes[0].body.version, 4);
    assert.equal(s.writes[0].body.reinstatedOn, today);
    assert.equal(s.writes[0].body.approvalDocumentId, 'doc-1');
    assert.equal(s.writes[0].body.coverStartsOn, undefined);
    assert.ok(s.state.uploads.every(u => u.includes('INSURER_REINSTATEMENT_LETTER')) && s.state.uploads.length > 0);
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // A concurrent renewal or reinstatement: a toast and the sheet closes.
    s = await setup(browser, available(), 1440, [{ status: 409, body: { code: 'POLICY_ALREADY_RENEWED_OR_REINSTATED', detail: 'Changed.' } }]); page = s.page;
    await page.goto(base + '/policies/policy-c?do=reinstate');
    await page.getByRole('heading', { name: 'Reinstate policy HLTH-1' }).waitFor();
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByText('This policy was already renewed or reinstated').waitFor();
    await page.getByRole('heading', { name: 'Reinstate policy HLTH-1' }).waitFor({ state: 'detached' });
    await s.context.close();

    // Premium fell due meanwhile: the pending dialog replaces the sheet.
    s = await setup(browser, available(), 1440, [{ status: 422, body: { code: 'REINSTATE_PAYMENT_PENDING', detail: 'Pay first.', overdueAmount: 900 } }]); page = s.page;
    await page.goto(base + '/policies/policy-c?do=reinstate');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByRole('heading', { name: 'Payment is pending' }).waitFor();
    await page.getByText(/₹900/).waitFor();
    await s.context.close();

    // The same race without an amount: the dialog names none.
    s = await setup(browser, available(), 1440, [{ status: 422, body: { code: 'REINSTATE_PAYMENT_PENDING', detail: 'Server text.' } }]); page = s.page;
    await page.goto(base + '/policies/policy-c?do=reinstate');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByRole('heading', { name: 'Payment is pending' }).waitFor();
    await page.getByText('Please complete the overdue payment before you reinstate this policy.').waitFor();
    assert.equal(await page.getByRole('dialog').getByText('₹').count(), 0);
    await s.context.close();

    // A field error on the letter shows on the letter drop (not on another field); the next submit works.
    s = await setup(browser, available(), 1440, [{ status: 422, body: { code: 'INVALID_REINSTATEMENT', detail: 'Server text.', errors: [{ field: 'documentId', message: 'The letter is not readable' }] } }]); page = s.page;
    await page.goto(base + '/policies/policy-c?do=reinstate');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByText('The letter is not readable').waitFor();
    await page.getByText('Fix the highlighted fields and try again.').waitFor();
    assert.equal(await page.getByText('The letter is not readable').count(), 1);
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByText('Policy reinstated').waitFor();
    assert.equal(s.writes.length, 2);
    await s.context.close();

    // A stale version: the banner, the latest loaded, the letter kept and the sheet open; the retry carries the new version and a new key.
    s = await setup(browser, available(), 1440, [{ status: 409, body: { code: 'CONCURRENT_MODIFICATION', detail: 'Server text.' } }]); page = s.page;
    await page.goto(base + '/policies/policy-c?do=reinstate');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    s.state.view = available({ version: 5 });
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByText(/changed while you were here/).waitFor();
    assert.equal(await page.getByText('This policy was already renewed or reinstated').count(), 0);
    await page.getByRole('heading', { name: 'Reinstate policy HLTH-1' }).waitFor();
    await page.getByText('letter.pdf').first().waitFor();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByText('Policy reinstated').waitFor();
    assert.equal(s.writes[1].body.version, 5);
    assert.notEqual(s.writes[1].key, s.writes[0].key);
    await s.context.close();

    // Changed cover dates are sent; unchanged ones are not.
    s = await setup(browser, available()); page = s.page;
    await page.goto(base + '/policies/policy-c?do=reinstate');
    const endBefore = await page.getByLabel('Cover end').inputValue();
    await page.getByLabel('Cover start').fill(iso(-28));
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    await page.getByRole('button', { name: 'Reinstate policy', exact: true }).last().click();
    await page.getByText('Policy reinstated').waitFor();
    assert.equal(s.writes[0].body.coverStartsOn, iso(-28));
    assert.equal(s.writes[0].body.coverEndsOn, new Date(Date.parse(endBefore + 'T00:00:00Z') + 2 * 86400000).toISOString().slice(0, 10));
    await s.context.close();

    // No payment on record: "Nothing overdue" instead of Paid.
    s = await setup(browser, available({ lastPayment: undefined })); page = s.page;
    await page.goto(base + '/policies/policy-c?do=reinstate');
    await page.getByText('Nothing overdue').waitFor();
    assert.equal(await page.getByText('Paid', { exact: true }).count(), 0);
    await s.context.close();

    // The policy list: a cancelled row and a superseded one, at desktop and phone widths; the row action opens the form.
    for (const width of [1440, 390]) {
      s = await setup(browser, available(), width, [], [listRow(), listRow({ id: 'policy-s', policyNumber: 'HLTH-2', supersededBy: { policyId: 'policy-p2', policyNumber: 'P002' }, reinstateUntil: undefined })]); page = s.page;
      await page.goto(base + '/policies');
      const shown = (text) => page.getByText(text).locator('visible=true');
      await shown('Reason: Cheque bounced').first().waitFor();
      await shown('Cancelled: Superseded').first().waitFor();
      await shown(/Reinstate until/).first().waitFor();
      assert.equal(await shown('Reason: Cheque bounced').count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
      assert.equal(await page.getByRole('button', { name: 'Actions for Policy HLTH-2' }).locator('visible=true').count(), 0);
      await page.getByRole('button', { name: 'Actions for Policy HLTH-1' }).locator('visible=true').first().click();
      await page.getByText('Reinstate policy', { exact: true }).locator('visible=true').first().click();
      await page.getByRole('heading', { name: 'Reinstate policy HLTH-1' }).waitFor();
      assert.ok(s.state.navigations.some(u => u.includes('do=reinstate')), 'row action navigated to ?do=reinstate');
      assert.deepEqual(s.errors, []);
      await s.context.close();
    }

    // Blocked: no action, and the banner says why.
    s = await setup(browser, available({ available: false, blockedBy: ['WINDOW_CLOSED'] })); page = s.page;
    await page.goto(base + '/policies/policy-c');
    await page.getByText(`Reinstate was available until`).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Reinstate policy' }).count(), 0);
    await s.context.close();
    s = await setup(browser, available({ available: false, blockedBy: ['REFUND_RECORDED'] })); page = s.page;
    await page.goto(base + '/policies/policy-c');
    await page.getByText('A refund was recorded — undo it with the insurer first').waitFor();
    await s.context.close();

    // Phone: the sheet fits.
    s = await setup(browser, available(), 390); page = s.page;
    await page.goto(base + '/policies/policy-c?do=reinstate');
    await page.getByRole('heading', { name: 'Reinstate policy HLTH-1' }).waitFor();
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await page.screenshot({ path: output + '/phone.png', animations: 'disabled' });
    assert.deepEqual(s.errors, []);
    await s.context.close();
    console.log('reinstate browser checks passed');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
