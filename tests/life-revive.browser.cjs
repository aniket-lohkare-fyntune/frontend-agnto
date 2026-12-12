const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const base = process.env.BROCORE_WEB_TEST_URL || 'http://127.0.0.1:5173';
const iso = (days) => new Date(Date.now() + days * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const today = iso(0);
const pdf = Buffer.from('%PDF-1.4 letter');

const lapsed = (revival) => ({
  current: 'LAPSED', since: iso(-40), possibleLapse: false, allowedNext: ['PAID_UP'],
  history: [{ id: 'h1', status: 'LAPSED', effectiveOn: iso(-40), occurredAt: new Date().toISOString() }],
  revival,
});
const blocked = { available: false, blockedBy: ['DUES_PENDING'], overdueAmount: 2500, overdueCount: 2, revivalEndsOn: iso(500),
  overdueDues: [{ dueId: 'd1', instalmentNumber: 1, dueOn: iso(-90), outstandingAmount: 1250 }, { dueId: 'd2', instalmentNumber: 2, dueOn: iso(-60), outstandingAmount: 1250 }] };
const open = { available: true, blockedBy: [], overdueAmount: 0, overdueCount: 0, overdueDues: [], revivalEndsOn: iso(500) };
const over = { available: false, blockedBy: ['PERIOD_OVER'], overdueAmount: 0, overdueCount: 0, overdueDues: [], revivalEndsOn: iso(-3) };

async function setup(browser, revival, width = 1440, posts = []) {
  const uploads = [];
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const writes = [];
  let life = lapsed(revival);
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/api/v1', '');
    let body = [], status = 200;
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'tenant', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Ops Person', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'tenant', tenantCode: 'example', tenantName: 'Example Broker', product: 'BROKER', permissions: ['policy:read', 'servicing:decide'], capabilities: [], features: {} };
    else if (path === '/reference-data') body = { version: 'test', lists: { lobs: [{ code: 'TERM', label: 'Term life', constraints: { group: 'LIFE', enabled: true, casesEnabled: true, insurerCategories: [], businessTypes: ['NEW'], planTypes: [] } }], lobGroups: [{ code: 'LIFE', label: 'Life', constraints: {} }] } };
    else if (path === '/policies/policy-2') body = { id: 'policy-2', caseReference: 'C-2', stage: 'ISSUED', lob: 'TERM', version: 1, proposerName: 'Lal Life', proposerPartyId: 'party-2', insurerName: 'Example Life', businessType: 'NEW', coverStartsOn: iso(-400), coverEndsOn: iso(4000), documents: [], history: [], timeline: [], sections: {}, allowedActions: [], requirements: [], insured: [], nominees: [], booked: true, premium: { components: [] }, policy: { policyNumber: 'LIFE-1', issuedOn: iso(-400) }, servicing: { freeLookApplicable: false } };
    else if (path === '/policies/policy-2/servicing-requests') body = [];
    else if (path === '/policies') body = { content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 };
    else if (path === '/documents' && req.method() === 'POST') { uploads.push(req.postData() || ''); status = 201; body = { id: (req.postData() || '').includes('health.pdf') ? 'doc-health' : 'doc-letter', name: 'file.pdf', contentType: 'application/pdf', size: 15 }; }
    else if (path === '/policies/policy-2/life-status') {
      if (req.method() === 'POST') {
        const sent = req.postDataJSON(); writes.push(sent);
        const next = posts.shift();
        if (next) { status = next.status; body = next.body; }
        else { life = { current: 'REVIVED', since: sent.effectiveOn, possibleLapse: false, allowedNext: [], history: [{ id: 'h2', status: 'REVIVED', effectiveOn: sent.effectiveOn, revivalInterestAmount: 1250, healthDeclarationDocumentId: 'doc-health', occurredAt: new Date().toISOString() }, ...life.history], revival: { available: false, blockedBy: ['NOT_APPLICABLE'], overdueCount: 0, overdueDues: [] } }; body = life; }
      } else body = life;
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { context, page, errors, writes, uploads };
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    // Overdue premiums: the dues are listed and Revive is disabled.
    let s = await setup(browser, blocked); let { page } = s;
    await page.goto(base + '/policies/policy-2');
    await page.getByRole('tab', { name: 'Servicing' }).click();
    await page.getByText('2 premiums overdue').waitFor();
    await page.getByRole('table', { name: 'Overdue premiums' }).waitFor();
    assert.equal(await page.getByRole('table', { name: 'Overdue premiums' }).getByRole('row').count(), 3);
    assert.equal(await page.getByRole('button', { name: 'Revive policy' }).isDisabled(), true);
    await page.getByText(/Available after all overdue premiums are paid, until/).waitFor();
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // Open: sheet, letter required, then the post.
    s = await setup(browser, open); page = s.page;
    await page.goto(base + '/policies/policy-2');
    await page.getByRole('tab', { name: 'Servicing' }).click();
    // The generic status sheet never offers REVIVED.
    await page.getByRole('button', { name: 'Record insurer status' }).click();
    await page.getByRole('button', { name: /^Status/ }).click();
    assert.equal(await page.getByRole('option', { name: 'Revived' }).count(), 0);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Revive policy' }).click();
    await page.getByRole('heading', { name: 'Revive policy' }).waitFor();
    assert.equal(await page.getByText(/Available after all overdue premiums are paid/).count(), 0);
    await page.getByLabel('Revival interest (₹)').fill('1,250');
    await page.getByRole('button', { name: 'Revive policy', exact: true }).last().click();
    await page.getByText('Upload the insurer’s revival letter').waitFor();
    assert.equal(s.writes.length, 0);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    await page.locator('input[type=file]').last().setInputFiles({ name: 'health.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('health.pdf').first().waitFor();
    await page.getByRole('button', { name: 'Revive policy', exact: true }).last().click();
    await page.getByText('Policy revived').waitFor();
    const sent = s.writes[0];
    assert.equal(sent.status, 'REVIVED');
    assert.equal(sent.expectedCurrent, 'LAPSED');
    assert.equal(sent.effectiveOn, today);
    assert.equal(sent.documentId, 'doc-letter');
    assert.equal(sent.healthDeclarationDocumentId, 'doc-health');
    assert.equal(sent.revivalInterestAmount, '1250');
    assert.ok(s.uploads.some(u => u.includes('INSURER_REVIVAL_LETTER')) && s.uploads.some(u => u.includes('HEALTH_DECLARATION')));
    await page.getByText(/Revival interest/).waitFor();
    await page.getByRole('button', { name: 'Health declaration' }).waitFor();
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // A field error on the letter shows on the letter drop; the next submit works.
    s = await setup(browser, open, 1440, [{ status: 422, body: { code: 'INVALID_LIFE_STATUS', detail: 'Server text.', errors: [{ field: 'documentId', message: 'The letter is not readable' }] } }]); page = s.page;
    await page.goto(base + '/policies/policy-2');
    await page.getByRole('tab', { name: 'Servicing' }).click();
    await page.getByRole('button', { name: 'Revive policy' }).click();
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    await page.getByRole('button', { name: 'Revive policy', exact: true }).last().click();
    await page.getByText('The letter is not readable').waitFor();
    await page.getByRole('button', { name: 'Revive policy', exact: true }).last().click();
    await page.getByText('Policy revived').waitFor();
    assert.equal(s.writes.length, 2);
    await s.context.close();

    // A stale status refetches and says so.
    s = await setup(browser, open, 1440, [{ status: 409, body: { code: 'CONCURRENT_MODIFICATION', detail: 'Changed.' } }]); page = s.page;
    await page.goto(base + '/policies/policy-2');
    await page.getByRole('tab', { name: 'Servicing' }).click();
    await page.getByRole('button', { name: 'Revive policy' }).click();
    await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('letter.pdf').first().waitFor();
    await page.getByRole('button', { name: 'Revive policy', exact: true }).last().click();
    await page.getByText(/status changed while you were here/).waitFor();
    await s.context.close();

    // Revival period over: no button.
    s = await setup(browser, over); page = s.page;
    await page.goto(base + '/policies/policy-2');
    await page.getByRole('tab', { name: 'Servicing' }).click();
    await page.getByText(/Revival period ended on/).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Revive policy' }).count(), 0);
    await s.context.close();
    console.log('life revive browser checks passed');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
