const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');

const base = process.env.BROCORE_WEB_TEST_URL || 'http://127.0.0.1:5173';
const emptyPage = { content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 };
const proposal = {
  id: 'proposal-1', caseReference: 'CASE-1', stage: 'PROPOSAL_SUBMITTED', lob: 'HEALTH',
  insurerName: 'Example Health', proposerName: 'Asha Rao', businessType: 'NEW',
  daysInStage: 3,
  sections: {}, history: [], documents: [], insured: [], nominees: [], requirements: [],
  allowedActions: ['REJECT', 'WITHDRAW'], version: 1,
};
const review = { ...proposal, id: 'proposal-2', caseReference: 'CASE-2', stage: 'UNDER_REVIEW', daysInStage: 20 };
const policy = {
  ...proposal, id: 'policy-1', stage: 'ISSUED', proposerPartyId: 'party-1',
  policy: { policyNumber: 'HLTH-1' }, timeline: [],
  premium: {
    netPremium: 1000, grossPremium: 1180, paymentFrequencyLabel: 'Single',
    schedule: { paymentTerm: 'SINGLE', instalmentPremium: 1180, currentDueOn: '2026-11-02' },
    components: [{ id: 'tax', kind: 'TAX', label: 'GST', amount: 180, ratePercent: 18 }],
  },
  allowedActions: [], servicing: { freeLookApplicable: false },
};

async function setup(browser, viewport, reducedMotion) {
  const page = await browser.newPage({ viewport, reducedMotion });
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(30000);
  const errors = [];
  const queueRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    let body = [];
    if (path === '/auth/refresh') {
      body = { accessToken: 'fixture', userId: 'user', tenantId: 'tenant', passwordChangeRequired: false };
    } else if (path === '/me') {
      body = {
        user: { id: 'user', fullName: 'Ops Person', status: 'ACTIVE', mustChangePassword: false },
        tenantId: 'tenant', tenantCode: 'example', tenantName: 'Example Broker', product: 'BROKER',
        permissions: ['case:read', 'policy:read', 'policy:correct', 'payment:record', 'servicing:request', 'endorsement:raise'], capabilities: [], features: {},
      };
    } else if (path === '/reference-data') {
      body = { version: 'test', lists: { lobs: [], lobGroups: [] } };
    } else if (path === '/cases/proposal-1') {
      body = proposal;
    } else if (path === '/policies/policy-1') {
      body = policy;
    } else if (path === '/cases/policy-1/dues') {
      body = [{ id: 'due-1', instalmentNumber: 1, dueOn: '2026-11-02', amount: 1180, paidAmount: 0, outstandingAmount: 1180, status: 'PENDING' }];
    } else if (path === '/cases/queue') {
      const sort = url.searchParams.getAll('sort');
      const page = Number(url.searchParams.get('page') ?? 0);
      const size = Number(url.searchParams.get('size'));
      const ordered = sort[0] === 'daysInStage,asc' ? [proposal, review] : [review, proposal];
      queueRequests.push({ sort, page, size });
      body = { content: ordered.slice(page, page + 1), page, size, totalElements: 2, totalPages: 2 };
    } else if (path === '/policies') {
      body = emptyPage;
    } else if (path === '/forms/HEALTH') {
      body = { sections: [] };
    } else if (path.startsWith('/options/')) {
      body = { items: [{ value: 'OTHER', label: 'Other' }] };
    }
    await route.fulfill({ json: body });
  });
  return { page, errors, queueRequests };
}

async function checkInStageSort(page, queueRequests) {
  await page.goto(base + '/proposals');
  const header = page.getByRole('columnheader', { name: /^In stage/ });
  const stageHeader = page.getByRole('columnheader', { name: 'Stage', exact: true });
  const table = page.getByRole('table');
  await table.getByText('CASE-2', { exact: true }).waitFor();
  assert.equal(await stageHeader.getByRole('button').count(), 0);
  assert.equal(await header.getAttribute('aria-sort'), 'none');
  assert.equal(await header.locator('.lucide-arrow-up-down').isVisible(), true);
  await header.getByRole('button', { name: 'In stage, sort ascending' }).press('Enter');
  await table.getByText('CASE-1', { exact: true }).waitFor();
  assert.equal(await header.getAttribute('aria-sort'), 'ascending');
  assert.equal(await header.locator('.lucide-arrow-up').isVisible(), true);
  await page.getByRole('button', { name: 'Show more' }).click();
  await table.getByText('CASE-2', { exact: true }).waitFor();
  assert.deepEqual(await table.locator('tbody tr td:first-child').allTextContents(), ['CASE-1', 'CASE-2']);
  assert.ok(queueRequests.some(({ page, sort }) => page === 1 && sort[0] === 'daysInStage,asc'));
  await header.getByRole('button', { name: 'In stage, sort descending' }).click();
  await table.getByText('CASE-1', { exact: true }).waitFor({ state: 'detached' });
  assert.deepEqual(await table.locator('tbody tr td:first-child').allTextContents(), ['CASE-2']);
  assert.equal(await header.getAttribute('aria-sort'), 'descending');
  assert.equal(await header.locator('.lucide-arrow-down').isVisible(), true);
  assert.ok(queueRequests.some(({ page, sort }) => page === 0 && sort[0] === 'daysInStage,desc'));
  assert.ok(queueRequests.filter(({ size }) => size === 1).every(({ sort }) => sort.length === 0));
}

async function expectOnlyDrawer(page, title) {
  await page.getByRole('dialog', { name: title, exact: true }).getByRole('heading', { name: title, exact: true }).waitFor();
  // The underlying drawer must be visually hidden even during the action's entrance animation.
  // An accessible-role count by itself would miss an inert drawer still on screen.
  const visibleTitles = await page.locator('[role="dialog"]').evaluateAll(dialogs => dialogs.flatMap(dialog => {
    const heading = document.getElementById(dialog.getAttribute('aria-labelledby'));
    return heading?.checkVisibility() ? [heading.textContent] : [];
  }));
  assert.deepEqual(visibleTitles, [title]);
}

async function checkDrawers(browser, viewport, reducedMotion) {
  const { page, errors, queueRequests } = await setup(browser, viewport, reducedMotion);
  try {
    if (viewport.width >= 768) await checkInStageSort(page, queueRequests);
    await page.goto(base + '/policies/policy-1');
    await expectOnlyDrawer(page, 'Policy HLTH-1');
    const premiumTab = page.getByRole('tab', { name: 'Premium & payments', exact: true });
    await premiumTab.click();
    await page.getByRole('region', { name: 'Payment schedule' }).getByText('Single premium', { exact: true }).waitFor();
    await page.getByRole('region', { name: 'Premium breakdown' }).getByText('GST').waitFor();
    const record = page.getByRole('region', { name: 'Dues' }).getByRole('button', { name: 'Record payment', exact: true });
    await record.focus();
    await page.keyboard.press('Enter');
    await expectOnlyDrawer(page, 'Record payment');
    await page.keyboard.press('Escape');
    await expectOnlyDrawer(page, 'Policy HLTH-1');
    assert.equal(await premiumTab.getAttribute('aria-selected'), 'true');
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Record payment');

    await page.getByRole('tab', { name: 'Servicing' }).click();
    const cancel = page.getByRole('button', { name: 'Cancel or exit', exact: true });
    await cancel.focus();
    await page.keyboard.press('Enter');
    await expectOnlyDrawer(page, 'Cancel or exit');
    if (reducedMotion === 'reduce') {
      const panelMotion = await page.getByRole('dialog', { name: 'Cancel or exit' })
        .getByRole('heading').evaluate(heading => getComputedStyle(heading.parentElement.parentElement).transitionProperty);
      assert.equal(panelMotion, 'none');
    }
    await page.keyboard.press('Escape');
    await expectOnlyDrawer(page, 'Policy HLTH-1');
    assert.equal(await page.getByRole('tab', { name: 'Servicing' }).getAttribute('aria-selected'), 'true');
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Cancel or exit');

    await page.getByRole('button', { name: 'Correct details', exact: true }).click();
    await expectOnlyDrawer(page, 'Correct details');
    await page.keyboard.press('Escape');
    await expectOnlyDrawer(page, 'Policy HLTH-1');

    await page.goto(base + '/policies/policy-1?do=endorse');
    await expectOnlyDrawer(page, 'Endorse · HLTH-1');
    assert.equal(new URL(page.url()).searchParams.has('do'), false);
    await page.keyboard.press('Escape');
    await expectOnlyDrawer(page, 'Policy HLTH-1');

    await page.goto(base + '/proposals/proposal-1');
    await expectOnlyDrawer(page, 'Proposal CASE-1');
    for (const title of ['Reject proposal', 'Withdraw proposal']) {
      await page.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: title }).click();
      await expectOnlyDrawer(page, title);
      await page.keyboard.press('Escape');
      await expectOnlyDrawer(page, 'Proposal CASE-1');
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'More actions');
    }
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(page.url(), errors, await page.locator('body').innerText());
    throw error;
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    await checkDrawers(browser, { width: 1440, height: 950 }, 'no-preference');
    await checkDrawers(browser, { width: 390, height: 844 }, 'reduce');
    console.log('Action drawer handoffs passed on desktop and mobile with reduced motion');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
