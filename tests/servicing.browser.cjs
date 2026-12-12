const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BROCORE_WEB_TEST_URL || 'http://127.0.0.1:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-servicing-qa';
fs.mkdirSync(output, { recursive: true });
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const later = new Date(Date.now() + 10 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

function policy(state) {
  return {
    id: 'policy-1', caseReference: 'C-1', stage: state.cancelled ? 'CANCELLED' : 'ISSUED', lob: 'HEALTH', version: 3,
    proposerName: 'Asha Rao', proposerPartyId: 'party-1', insurerName: 'Example Health', productName: 'Optima', planTypeCode: 'INDIVIDUAL',
    businessType: 'NEW', coverStartsOn: today, coverEndsOn: later, documents: [], history: [], timeline: state.timeline, sections: {},
    allowedActions: [], requirements: [], insured: [], nominees: [], booked: true,
    premium: { components: [] }, policy: { policyNumber: 'HLTH-1', issuedOn: today },
    servicing: { freeLookApplicable: true, documentReceivedOn: today, freeLookEndsOn: later, activeRequestId: state.request && state.request.status !== 'WITHDRAWN' ? state.request.id : undefined, activeRequestKind: state.request?.kind, activeRequestStatus: state.request?.status, scheduledEffectiveOn: state.request?.scheduled ? state.request.effectiveOn : undefined },
  };
}

async function setup(browser, width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const state = { request: undefined, timeline: [], cancelled: false };
  const writes = [];
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/api/v1', '');
    let body = [], status = 200;
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'tenant', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Ops Person', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'tenant', tenantCode: 'example', tenantName: 'Example Broker', product: 'BROKER', permissions: ['policy:read', 'servicing:request', 'servicing:decide'], capabilities: [], features: {} };
    else if (path === '/reference-data') body = { version: 'test', lists: { lobs: [{ code: 'HEALTH', label: 'Health', constraints: { group: 'HEALTH', enabled: true, casesEnabled: true, insurerCategories: [], businessTypes: ['NEW'], planTypes: [] } }, { code: 'TERM', label: 'Term life', constraints: { group: 'LIFE', enabled: true, casesEnabled: true, insurerCategories: [], businessTypes: ['NEW'], planTypes: [] } }], lobGroups: [{ code: 'HEALTH', label: 'Health', constraints: {} }, { code: 'LIFE', label: 'Life', constraints: {} }] } };
    else if (path === '/policies/policy-1') body = policy(state);
    else if (path === '/policies/policy-2') body = { ...policy({ timeline: [] }), id: 'policy-2', lob: 'TERM', proposerName: 'Lal Life', planTypeCode: undefined, servicing: { freeLookApplicable: false } };
    else if (path === '/policies/policy-2/servicing-requests') body = [];
    else if (path === '/policies/policy-2/life-status') {
      if (req.method() === 'POST') { const sent = req.postDataJSON(); writes.push({ life: sent }); state.life = { current: sent.status, since: sent.effectiveOn, possibleLapse: false, allowedNext: ['REVIVED', 'PAID_UP'], history: [{ id: 'h1', status: sent.status, effectiveOn: sent.effectiveOn, occurredAt: new Date().toISOString() }] }; }
      body = state.life ?? { current: 'IN_FORCE', since: today, possibleLapse: true, overdueSince: today, allowedNext: ['LAPSED', 'PAID_UP', 'MATURED'], history: [] };
    }
    else if (path === '/policies') body = { content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 };
    else if (path === '/options/CANCEL_REASON') body = { items: [{ value: 'CUSTOMER_REQUEST', label: 'Customer no longer wants the cover' }, { value: 'VEHICLE_SOLD', label: 'Vehicle sold' }, { value: 'FREE_LOOK', label: 'Free look' }, { value: 'OTHER', label: 'Other' }] };
    else if (path === '/policies/policy-1/servicing-requests' && req.method() === 'POST') {
      const sent = req.postDataJSON(); writes.push({ capture: sent, key: req.headers()['idempotency-key'] });
      state.request = { id: 'req-1', policyId: 'policy-1', policyNumber: 'HLTH-1', lob: 'HEALTH', customerName: 'Asha Rao', kind: sent.kind, status: 'REQUESTED', reasonCode: sent.reasonCode, reasonLabel: 'Customer no longer wants the cover', requesterKind: sent.requesterKind, channel: sent.channel, receivedAt: new Date().toISOString(), receiptUnverified: false, scheduled: false, takenByUserId: 'user', version: 0, events: [] };
      status = 201; body = state.request;
    } else if (path === '/policies/policy-1/servicing-requests') body = state.request ? [state.request] : [];
    else if (path === '/servicing-requests/req-1/decision') {
      const sent = req.postDataJSON(); writes.push({ decision: sent });
      state.request = { ...state.request, status: 'ACCEPTED', effectiveOn: sent.effectiveOn, scheduled: sent.effectiveOn > today, version: 1, refund: { status: 'EXPECTED', basis: sent.refundBasis, version: 0 } };
      body = state.request;
    } else if (path === '/servicing-requests') body = { content: state.request ? [state.request] : [], page: 0, size: 25, totalElements: state.request ? 1 : 0, totalPages: 1 };
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { context, page, errors, writes, state };
}

async function select(page, label, option) {
  await page.getByRole('button', { name: new RegExp(label) }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    const s = await setup(browser); const { page } = s;
    await page.goto(base + '/policies/policy-1');
    await page.getByText(/Free look open until/).waitFor();
    await page.getByRole('button', { name: 'Cancel or exit' }).click();
    await page.getByRole('heading', { name: 'Cancel or exit' }).waitFor();
    await select(page, 'What the customer asks for', 'Cancellation');
    await page.getByRole('button', { name: /^Reason/ }).click();
    // Motor-only and own-kind reasons are not offered on health.
    assert.equal(await page.getByRole('option', { name: 'Vehicle sold' }).count(), 0);
    assert.equal(await page.getByRole('option', { name: 'Free look' }).count(), 0);
    await page.getByRole('option', { name: 'Customer no longer wants the cover' }).click();
    await select(page, 'Received by', 'Email');
    await page.getByRole('button', { name: 'Save request' }).click();
    await page.getByText(/The policy stays in force until the insurer accepts/).waitFor();
    assert.equal(s.writes[0].capture.kind, 'CANCELLATION');
    assert.equal(s.writes[0].capture.requesterKind, 'CUSTOMER');
    assert.ok(s.writes[0].key);
    assert.equal(await page.getByRole('button', { name: 'Cancel or exit' }).count(), 0);

    // Operations record the insurer's decision for a later date: scheduled, not cancelled yet.
    await page.getByRole('tab', { name: 'Servicing' }).click();
    await page.getByRole('button', { name: "Insurer's decision" }).click();
    await select(page, 'Decision', 'Accepted');
    await page.getByLabel('Cover ends from').fill(later);
    await select(page, 'Refund basis', 'Amount stated by the insurer');
    await page.getByRole('button', { name: 'Record decision' }).click();
    await page.getByText(/cover ends from/).first().waitFor();
    assert.equal(s.writes.at(-1).decision.effectiveOn, later);
    assert.equal(s.writes.at(-1).decision.refundBasis, 'INSURER_QUOTED');
    await page.getByRole('button', { name: 'Update refund' }).waitFor();
    await page.screenshot({ path: output + '/policy.png' });
    assert.deepEqual(s.errors, []);

    await page.goto(base + '/cancellations');
    await page.getByRole('heading', { name: 'Cancellations' }).waitFor();
    await page.getByRole('link', { name: /Asha Rao/ }).waitFor();
    await page.screenshot({ path: output + '/queue.png' });
    await s.context.close();

    // Life: a possible lapse, then the insurer's lapse recorded.
    const life = await setup(browser);
    await life.page.goto(base + '/policies/policy-2');
    assert.equal(await life.page.getByRole('button', { name: 'Renewal' }).count(), 0);
    await life.page.getByRole('tab', { name: 'Servicing' }).click();
    await life.page.getByText(/Possible lapse/).waitFor();
    await life.page.getByRole('button', { name: 'Record insurer status' }).click();
    await select(life.page, '^Status', 'Lapsed');
    await life.page.getByRole('button', { name: 'Save status' }).click();
    await life.page.getByText(/Lapsed from/).waitFor();
    assert.equal(life.writes.at(-1).life.expectedCurrent, 'IN_FORCE');
    assert.equal(life.writes.at(-1).life.status, 'LAPSED');
    assert.deepEqual(life.errors, []);
    await life.context.close();

    const phone = await setup(browser, 390);
    await phone.page.goto(base + '/policies/policy-1');
    await phone.page.getByRole('button', { name: 'Cancel or exit' }).click();
    await phone.page.getByRole('heading', { name: 'Cancel or exit' }).waitFor();
    await phone.page.waitForTimeout(400);
    assert.equal(await phone.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await phone.page.screenshot({ path: output + '/phone.png', animations: 'disabled' });
    assert.deepEqual(phone.errors, []);
    await phone.context.close();
    console.log('servicing browser checks passed');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
