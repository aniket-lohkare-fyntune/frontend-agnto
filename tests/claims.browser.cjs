const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BROCORE_WEB_TEST_URL || 'http://127.0.0.1:5173';
const output = process.env.BROCORE_UI_OUTPUT_DIR || '/tmp/brocore-claims-qa';
fs.mkdirSync(output, { recursive: true });
const iso = (days) => new Date(Date.now() + days * 86400000).toISOString();
const day = (days) => iso(days).slice(0, 10);

const PERMS = ['claim:read', 'claim:report', 'claim:handle', 'claim:assign', 'claim:manage', 'policy:read', 'lead:read', 'servicing:request', 'servicing:decide'];
const row = (o) => ({ id: 'c-1', reference: 'CL-000001', status: 'UNDER_REVIEW', intakeState: 'COMPLETE', lob: 'PRIVATE_CAR', benefitCode: 'MOTOR_OWN_DAMAGE', route: 'CASHLESS',
  policyId: 'p-1', insurerName: 'Example General', policyNumber: 'CAR-2002', insuredName: 'MH01AB1234', customerPartyId: 'party-1', customerName: 'Asha Rao', handlerUserId: 'user', handlerName: 'Claims Agent',
  nextAction: 'Chase the surveyor', nextActionDueAt: iso(-1), urgency: 'URGENT', coverConcerns: [], ...o });
const ROWS = [row({}), row({ id: 'c-2', reference: 'CL-000002', status: 'QUERY_RAISED', customerName: 'Ravi Kumar', handlerUserId: undefined, handlerName: undefined, nextAction: undefined, nextActionDueAt: undefined,
  urgency: 'NORMAL', coverConcerns: ['LATE_REPORT'], insurerClaimNumber: 'IC-77', openQueries: 1, queryDaysOpen: 4 }),
  row({ id: 'c-3', reference: 'CL-000003', status: 'SETTLED', customerName: 'Mina Shah', nextAction: undefined, nextActionDueAt: undefined, urgency: 'NORMAL' })];
const BASE_ACTIONS = ['EDIT', 'ASSIGN', 'ASSIGN_TO_ME', 'SET_NEXT_ACTION', 'LOG_CONTACT', 'LINK_CLAIM', 'RECORD_INSURER_UPDATE', 'RAISE_QUERY', 'RESOLVE_QUERY', 'ADD_DOCUMENT'];
const fullClaim = (r, o = {}) => ({ ...r, policyVisible: true, policyChangedSinceIntake: false, eventDateUnknown: false, duplicateSuggestions: 0, links: [], queries: [], documents: [], openQueries: 0, version: 3,
  benefitLabel: 'Own damage', eventOn: day(-4), reportedAt: iso(-2), channel: 'PHONE', description: 'Hit a wall', insuredItemName: 'MH01AB1234', details: {},
  allowedActions: BASE_ACTIONS,
  policySnapshot: { policyId: 'p-1', policyNumber: 'CAR-2002', lob: 'PRIVATE_CAR', stage: 'ISSUED', insurerId: 'i', insurerName: 'Example General', planTypeCode: 'BUNDLED', customerPartyId: 'party-1', customerName: 'Asha Rao',
    coverStartsOn: day(-200), coverEndsOn: day(160), insuredItems: [{ id: 'item-1', kind: 'VEHICLE', displayName: 'MH01AB1234' }], coverages: [{ code: 'OWN_DAMAGE', sumInsured: 500000 }],
    nominees: [{ partyId: 'party-9', name: 'Nina Rao', sharePercent: 100 }] }, ...o });
const FORM = { lob: 'PRIVATE_CAR', stage: 'CREATE', version: '1', sections: [{ code: 'CLAIM_LOSS', label: 'Loss', ownerScope: 'CLAIM', repeatable: false,
  fields: [{ key: 'garage_name', label: 'Garage name', valueType: 'TEXT', requiredOn: ['SUBMIT', 'ISSUE'], minimal: true, editable: true, captureStage: 'PROPOSAL' }] }] };
const field = (key, label, valueType, o = {}) => ({ key, label, valueType, requiredOn: [], minimal: false, editable: true, captureStage: 'PROPOSAL', ...o });
const OUTCOME_FORMS = {
  MOTOR_OWN_DAMAGE: { lob: 'PRIVATE_CAR', stage: 'OUTCOME', version: 'o1', sections: [{ code: 'SETTLEMENT', label: 'Settlement', ownerScope: 'CLAIM', repeatable: false, fields: [
    field('settlement_basis', 'Settlement basis', 'REFERENCE', { options: { source: 'INLINE', freeTextAllowed: false, inline: [{ value: 'REPAIR', label: 'Repair' }, { value: 'TOTAL_LOSS', label: 'Total loss' }] } }),
    field('idv_paid', 'IDV paid', 'DECIMAL', { uiConfig: { format: 'money' } })] }] },
  MOTOR_THIRD_PARTY: { lob: 'PRIVATE_CAR', stage: 'OUTCOME', version: 'o2', sections: [{ code: 'COURT', label: 'Court', ownerScope: 'CLAIM', repeatable: false, fields: [field('next_hearing_on', 'Next hearing on', 'DATE')] }] },
  LIFE_DEATH: { lob: 'TERM', stage: 'OUTCOME', version: 'o3', sections: [{ code: 'DEATH_SETTLEMENT', label: 'Death settlement', ownerScope: 'CLAIM', repeatable: false, fields: [field('sum_assured_paid', 'Sum assured paid', 'DECIMAL', { uiConfig: { format: 'money' } })] }] },
};
const LIFE_FORM = { lob: 'TERM', stage: 'DETAILS', version: 'l1', sections: [{ code: 'CLAIMANT', label: 'Claimant', ownerScope: 'CLAIM', repeatable: false, fields: [field('claimant_name', 'Claimant name', 'TEXT'), field('claimant_mobile', 'Claimant mobile', 'TEXT')] }] };
const suggestion = (kind) => kind === 'CANCEL_POLICY'
  ? { kind, label: 'Cancel policy (total loss)', reason: 'The vehicle was settled as a total loss.', policyId: 'p-1', endpoint: '/policies/p-1/servicing-requests', prefill: { kind: 'CANCELLATION', reasonCode: 'TOTAL_LOSS', requestedEffectiveOn: '2026-10-30', note: 'Total loss settled on claim CL-000010' } }
  : { kind, label: 'Record death on the policy', reason: 'The death claim is settled.', policyId: 'p-1', endpoint: '/policies/p-1/life-status', prefill: { expectedCurrent: 'IN_FORCE', status: 'TERMINATED_ON_DEATH', effectiveOn: '2026-10-30', insurerReference: 'IC-LIFE-1', note: 'Death claim settled' } };
// No cover refusal: an unavailable benefit stays pickable (with an information note).
const BENEFITS = [
  { code: 'MOTOR_OWN_DAMAGE', label: 'Own damage', lobGroup: 'MOTOR', fixedBenefit: false, routes: ['CASHLESS', 'REIMBURSEMENT'], requiresCoverage: ['OWN_DAMAGE'], excludedPlanTypes: [], available: true },
  { code: 'MOTOR_THIRD_PARTY', label: 'Third-party liability', lobGroup: 'MOTOR', fixedBenefit: false, routes: ['LIABILITY'], requiresCoverage: ['THIRD_PARTY'], excludedPlanTypes: ['BUNDLED'], available: false } ];
const POLICY = { id: 'p-1', caseReference: 'C-1', stage: 'ISSUED', lob: 'PRIVATE_CAR', proposerPartyId: 'party-1', proposerName: 'Asha Rao', insurerName: 'Example General', planTypeCode: 'BUNDLED', planTypeLabel: 'Bundled',
  policy: { policyNumber: 'CAR-2002' }, coverStartsOn: day(-200), coverEndsOn: day(160), documents: [], insured: [{ id: 'item-1', title: 'Maruti Swift', registrationNumber: 'MH01AB1234', coverages: [{ id: 'cv', code: 'OWN_DAMAGE' }], nominees: [] }],
  nominees: [], premium: { components: [] }, timeline: [], booked: true, version: 1, sections: {}, context: {} };

// The record flow: a cashless motor claim with two documents, kept in a small stateful mock (events newest first).
const doc = (id, o = {}) => ({ id, documentId: 'f-' + id, fileName: id + '.pdf', contentType: 'application/pdf', documentTypeLabel: 'Estimate', sensitivity: 'GENERAL',
  restricted: false, addedByName: 'Claims Agent', addedAt: iso(-1), version: 0, ...o });
const TYPES = [{ code: 'DISCHARGE_SUMMARY', label: 'Discharge summary', suggested: true }, { code: 'CLAIM_FORM', label: 'Claim form', suggested: true },
  { code: 'INSURER_DECISION_LETTER', label: 'Insurer decision letter' }, { code: 'CASHLESS_AUTHORISATION_LETTER', label: 'Cashless authorisation letter' }, { code: 'OTHER', label: 'Other' },
  ...Array.from({ length: 12 }, (_, i) => ({ code: 'EXTRA_' + i, label: 'Extra paper ' + i }))];
function flowClaim() {
  const c = fullClaim(row({ id: 'c-9', reference: 'CL-000010', status: 'INITIATED', nextAction: undefined, nextActionDueAt: undefined, urgency: 'NORMAL' }),
    { documents: [doc('d1', { documentTypeLabel: 'Repair estimate' }), doc('d2', { documentTypeLabel: 'Survey report' })] });
  return { claim: c, docs: [...c.documents], queries: [], events: [{ id: 'e0', kind: 'INTAKE_COMPLETED', actorName: 'Claims Agent', occurredAt: iso(-3) }], stale: false, tick: 0 };
}
/** Applies one write of the record flow and answers like the server (full ClaimView). */
function flowWrite(st, path, b) {
  const f = st.flow, c = f.claim, now = () => new Date(Date.now() + (f.tick += 3600_000)).toISOString();
  const bump = (o) => (f.claim = { ...c, ...o, documents: f.docs, queries: f.queries, openQueries: f.queries.filter((q) => q.status === 'OPEN').length, version: c.version + 1 });
  if (path.endsWith('/insurer-update')) {
    const num = (v) => (v === undefined ? undefined : Number(v));
    const u = { status: b.status, source: b.source, sourceName: b.sourceName, updatedOn: b.updatedOn, insurerClaimNumber: b.insurerClaimNumber, reference: b.reference, registeredOn: b.registeredOn,
      approvedOn: b.approvedOn, settledOn: b.settledOn, claimedAmount: num(b.claimedAmount), approvedAmount: num(b.approvedAmount), settledAmount: num(b.settledAmount),
      tdsAmount: num(b.tdsAmount), deductedAmount: num(b.deductedAmount), paidAmount: num(b.paidAmount), documentIds: b.documentIds, outcome: b.outcome, note: b.note, recordedAt: now() };
    const total = b.outcome && b.outcome.SETTLEMENT && b.outcome.SETTLEMENT.values.settlement_basis && b.outcome.SETTLEMENT.values.settlement_basis.id === 'TOTAL_LOSS';
    f.events.unshift({ id: 'e' + f.events.length, kind: 'INSURER_UPDATE', actorName: 'Claims Agent', occurredAt: now(), details: { previousInsurerUpdate: c.insurerUpdate, insurerUpdate: u } });
    return bump({ insurerUpdate: u, status: b.status, suggestedPolicyActions: total && b.status === 'SETTLED' ? [suggestion('CANCEL_POLICY')] : [] });
  }
  if (path.endsWith('/documents')) {
    const d = doc('up' + f.docs.length, { documentId: b.documentId, fileName: 'letter.pdf', documentTypeLabel: 'Insurer decision letter' });
    f.docs.push(d); f.events.unshift({ id: 'e' + f.events.length, kind: 'DOCUMENT_ADDED', actorName: 'Claims Agent', occurredAt: now() });
    return bump({});
  }
  if (path.endsWith('/queries')) {
    f.queries.push({ id: 'q-' + f.queries.length, raisedOn: b.raisedOn, insurerRef: b.insurerRef, documentsAsked: b.documentsAsked || [], askedText: b.askedText, note: b.note, expectedBy: b.expectedBy,
      documentsAskedLabels: (b.documentsAsked || []).map((k) => TYPES.find((t) => t.code === k).label), status: 'OPEN', daysOpen: 0, version: 0 });
    f.events.unshift({ id: 'e' + f.events.length, kind: 'QUERY_RAISED', actorName: 'Claims Agent', occurredAt: now() });
    return bump({ status: 'QUERY_RAISED' });
  }
  const q = f.queries.find((x) => path.includes('/' + x.id + '/'));
  Object.assign(q, { status: 'RESOLVED', resolvedOn: b.resolvedOn, resolutionNote: b.note, resolutionDocumentIds: b.documentIds || [] });
  f.events.unshift({ id: 'e' + f.events.length, kind: 'QUERY_RESOLVED', actorName: 'Claims Agent', occurredAt: now() });
  return bump({ status: f.queries.some((x) => x.status === 'OPEN') ? 'QUERY_RAISED' : 'UNDER_REVIEW' });
}

const CUSTOMER = { id: 'party-1', type: 'PERSON', displayName: 'Asha Rao', firstName: 'Asha', lastName: 'Rao', mobile: '9000000000', verified: false, possibleDuplicate: false, panOnFile: false, addresses: [], version: 1, leads: [] };

async function setup(browser, width = 1440, perms = PERMS) {
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
  const st = { formCalls: [], writes: [], lists: [], stale: false, staleIntake: false, fail422: false, dupes: false, dropFirst: false, byKey: {}, created: 0, allowed: null, flow: flowClaim(),
    claims: { 'c-1': fullClaim(ROWS[0]), 'c-3': fullClaim(ROWS[2]),
      'c-7': fullClaim(row({ id: 'c-7', reference: 'CL-000007', status: 'UNDER_REVIEW', benefitCode: 'MOTOR_THIRD_PARTY', route: 'LIABILITY' }), { benefitLabel: 'Third-party liability' }),
      'c-8': fullClaim(row({ id: 'c-8', reference: 'CL-000008', status: 'SETTLED', benefitCode: 'LIFE_DEATH', lob: 'TERM', nextAction: undefined, nextActionDueAt: undefined }), { benefitLabel: 'Death claim', lob: 'TERM', suggestedPolicyActions: [suggestion('LIFE_STATUS')],
        insurerUpdate: { status: 'SETTLED', source: 'INSURER', sourceName: 'Example Life', updatedOn: day(-2), recordedAt: iso(-2), note: 'Settled', outcome: { DEATH_SETTLEMENT: { values: { sum_assured_paid: '2500000' } } } } }) } };
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/api/v1', ''), q = url.searchParams, method = req.method();
    let body = [], status = 200;
    const sent = () => req.postDataJSON();
    const write = (extra = {}) => st.writes.push({ method, path, body: method === 'DELETE' ? undefined : sent(), key: req.headers()['idempotency-key'], ...extra });
    const fail = (code, detail, s = 409, extra = {}) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify({ code, detail, ...extra }) });
    if (path === '/auth/refresh') body = { accessToken: 'fixture', userId: 'user', tenantId: 'tenant', passwordChangeRequired: false };
    else if (path === '/me') body = { user: { id: 'user', fullName: 'Claims Agent', status: 'ACTIVE', mustChangePassword: false }, tenantId: 'tenant', tenantCode: 'example', tenantName: 'Example Broker', product: 'BROKER', permissions: perms, capabilities: [], features: {}, teamScope: false };
    else if (path === '/reference-data') body = { version: 'test', lists: {
      lobs: [{ code: 'PRIVATE_CAR', label: 'Private car', constraints: { group: 'MOTOR', enabled: true, casesEnabled: true, claimsEnabled: true, insurerCategories: [], businessTypes: ['NEW'], planTypes: [] } },
             { code: 'HEALTH', label: 'Health', constraints: { group: 'HEALTH', enabled: true, casesEnabled: true, claimsEnabled: true, insurerCategories: [], businessTypes: ['NEW'], planTypes: [] } }],
      lobGroups: [{ code: 'MOTOR', label: 'Motor', constraints: {} }, { code: 'HEALTH', label: 'Health', constraints: {} }] } };
    else if (path === '/claims/summary') body = { view: q.get('view'), total: 3, needsAction: 1, urgent: 1, overdue: 1, queryRaised: 1, unassignedInView: 1, mine: 2, unassigned: 1, team: 0, all: 3, drafts: 1,
      receivedThisMonth: 5, settledThisMonth: 2, paidThisMonth: 150000, ...st.summary };
    else if (path === '/claims/assignees') body = [{ id: 'user-2', fullName: 'Otto Ops' }];
    else if (/^\/claim-benefits\/[A-Z_]+\/document-types$/.test(path)) body = TYPES;
    else if (/^\/documents\/[\w-]+\/content$/.test(path)) return route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF\n' });
    else if (path === '/documents' && method === 'POST') { st.uploads = (st.uploads || 0) + 1; st.uploadBody = req.postData() || ''; body = { id: 'up-file-' + st.uploads, name: 'reply.pdf', contentType: 'application/pdf', size: 12 }; status = 201; }
    else if (path === '/claims/c-9' && method === 'GET') body = st.flow.claim;
    else if (path === '/claims/c-7/insurer-update' && method === 'POST') {
      write();
      if (st.hearing422) { st.hearing422 = false; return fail('INVALID_CLAIM', 'Invalid', 422, { errors: [{ field: 'outcome.COURT.next_hearing_on', message: 'Hearing date can’t be in the past' }] }); }
      body = st.claims['c-7'];
    }
    else if (path === '/claims/c-8/events') body = { content: [], page: 0, size: 50, totalElements: 0, totalPages: 1 };
    else if (path === '/claims/c-9/documents' && method === 'GET') body = st.flow.docs;
    else if (path === '/claims/c-9/queries' && method === 'GET') body = st.flow.queries;
    else if (path === '/claims/c-9/events') body = { content: st.flow.events, page: 0, size: 50, totalElements: st.flow.events.length, totalPages: 1 };
    else if (/^\/claims\/c-9\/(insurer-update|documents|queries)(\/[\w-]+\/resolve)?$/.test(path) && method === 'POST') {
      write(); const b = sent();
      if (st.flow.stale) { st.flow.stale = false; return fail('CONCURRENT_MODIFICATION', 'Changed meanwhile.'); }
      if (path.endsWith('insurer-update') && b.status === 'QUERY_RAISED') return fail('INVALID_CLAIM', 'Invalid', 422, { errors: [{ field: 'status', message: 'Raise a query from the Queries tab' }] });
      body = flowWrite(st, path, b); status = path.endsWith('documents') || path.endsWith('/queries') ? 201 : 200;
    }
    else if (path === '/claims' && method === 'GET') {
      st.lists.push(Object.fromEntries(url.searchParams.entries()));
      if (q.get('customerPartyId')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: [ROWS[0]], page: 0, size: 25, totalElements: 1, totalPages: 1 }) });
      const text = (q.get('q') || '').toLowerCase();
      let rows = ROWS.concat(st.extraRows || []).filter((r) => !text || r.customerName.toLowerCase().startsWith(text) || r.reference.toLowerCase() === text || (r.insurerClaimNumber || '').toLowerCase() === text);
      if (q.get('chip') === 'URGENT') rows = rows.filter((r) => r.urgency === 'URGENT');
      if (q.get('openQuery') === 'true') rows = rows.filter((r) => r.queryDaysOpen != null);
      const page = Number(q.get('page') || 0);
      body = { content: page > 0 && q.get('view') !== 'ALL' ? [] : rows, page, size: 25, totalElements: q.get('view') === 'ALL' && q.get('page') ? 30 : rows.length, totalPages: q.get('view') === 'ALL' && q.get('page') ? 2 : 1 };
    } else if (path === '/claims' && method === 'POST') {
      write();
      const key = req.headers()['idempotency-key'];
      if (st.byKey[key]) body = st.claims[st.byKey[key]];
      else if (st.fail422) { st.fail422 = false; status = 422; body = { code: 'INVALID_CLAIM', detail: 'The intake is incomplete', errors: [{ field: 'description', message: 'Describe what happened' }, { field: 'details.CLAIM_LOSS.garage_name', message: 'Name the garage' }] }; }
      else {
        status = 201; st.byKey[key] = 'c-new'; st.created += 1;
        st.claims['c-new'] = fullClaim(row({ id: 'c-new', reference: 'CL-000009', intakeState: 'DRAFT', status: undefined }), { ...sent(), version: 0, duplicateSuggestions: st.dupes ? 1 : 0, allowedActions: ['EDIT', 'COMPLETE', 'DELETE'] }); body = st.claims['c-new'];
        // The server commits, then the answer is lost.
        if (st.dropFirst) { st.dropFirst = false; return route.abort('failed'); }
      }
    } else if (path === '/claims/c-new/intake') {
      write(); const c = st.claims['c-new'];
      if (st.staleIntake) { st.staleIntake = false; status = 409; body = { code: 'CONCURRENT_MODIFICATION', detail: 'Changed meanwhile.' }; return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }); }
      st.claims['c-new'] = { ...c, ...sent(), version: c.version + 1 }; body = st.claims['c-new'];
    } else if (path === '/claims/c-new/duplicates') body = [{ claimId: 'c-1', reference: 'CL-000001', status: 'UNDER_REVIEW', eventOn: day(-4), daysApart: 1 }];
    else if (path === '/claims/c-new/complete') { write(); const c = st.claims['c-new']; st.claims['c-new'] = { ...c, intakeState: 'COMPLETE', status: 'INITIATED', version: c.version + 1, allowedActions: ['EDIT', 'SET_NEXT_ACTION', 'LOG_CONTACT'] }; body = st.claims['c-new']; }
    else if (/^\/claims\/c-new\/(links|duplicates\/c-1\/dismiss)$/.test(path)) { write(); const c = st.claims['c-new']; st.claims['c-new'] = { ...c, version: c.version + 1 }; body = st.claims['c-new']; }
    else if (/^\/claims\/[\w-]+$/.test(path) && method === 'GET') {
      const c = st.claims[path.split('/')[2]]; if (c) body = st.allowed && c.id === 'c-1' ? { ...c, allowedActions: st.allowed } : c; else { status = 404; body = { code: 'CLAIM_NOT_FOUND', detail: 'Not found' }; }
    } else if (/^\/claims\/c-1\/(assign|next-action|contacts)$/.test(path)) {
      write();
      if (st.stale) { st.stale = false; status = 409; body = { code: 'CONCURRENT_MODIFICATION', detail: 'Changed meanwhile.' }; }
      else body = st.claims['c-1'] = { ...st.claims['c-1'], version: st.claims['c-1'].version + 1 };
    } else if (path === '/claims/c-1/duplicates') body = [];
    else if (path === '/claims/c-1/documents' || path === '/claims/c-1/queries') body = [];
    else if (path === '/claims/c-1/events' || path === '/claims/c-new/events') body = { content: [{ id: 'e1', kind: 'INTAKE_COMPLETED', actorName: 'Claims Agent', occurredAt: iso(-1) }], page: 0, size: 50, totalElements: 1, totalPages: 1 };
    else if (path === '/claim-benefits') body = BENEFITS;
    else if (/^\/claim-forms\//.test(path)) {
      const benefit = path.split('/')[2];
      body = q.get('section') === 'OUTCOME' ? OUTCOME_FORMS[benefit] || { sections: [] } : benefit === 'MOTOR_OWN_DAMAGE' ? FORM : benefit === 'LIFE_DEATH' ? LIFE_FORM : { sections: [] };
      st.formCalls.push({ benefit, section: q.get('section'), stage: q.get('stage') });
    }
    else if (path === '/options/CANCEL_REASON') body = { items: [{ value: 'TOTAL_LOSS', label: 'Total loss' }, { value: 'VEHICLE_SOLD', label: 'Vehicle sold' }, { value: 'OTHER', label: 'Other' }] };
    else if (path === '/policies/p-1/servicing-requests' && method === 'POST') {
      write(); const b = sent(); st.flow.claim = { ...st.flow.claim, suggestedPolicyActions: [], version: st.flow.claim.version + 1 };
      body = { id: 'sr-1', kind: b.kind, status: 'DRAFT', version: 0 }; status = 201;
    }
    else if (path === '/policies/p-1/life-status' && method === 'GET') body = { current: 'IN_FORCE', possibleLapse: false, allowedNext: ['LAPSED', 'SURRENDERED'], history: [] };
    else if (path === '/policies/p-1/life-status' && method === 'POST') {
      write(); st.claims['c-8'] = { ...st.claims['c-8'], suggestedPolicyActions: [], version: st.claims['c-8'].version + 1 };
      body = { current: sent().status, possibleLapse: false, allowedNext: [], history: [] };
    }
    else if (path === '/policies' && method === 'GET' && q.get('q') === 'nothing') body = { content: [], page: 0, size: 8, totalElements: 0, totalPages: 0 };
    else if (path === '/policies' && method === 'GET') body = { content: [{ id: 'p-1', caseReference: 'C-1', stage: 'ISSUED', lob: 'PRIVATE_CAR', policyNumber: 'CAR-2002', insurerName: 'Example General', proposerName: 'Asha Rao', registrationNumber: 'MH01AB1234', coverStartsOn: day(-200), coverEndsOn: day(160) }], page: 0, size: 8, totalElements: 1, totalPages: 1 };
    else if (path === '/policies/p-1') body = POLICY;
    else if (path === '/policies/p-1/claims') body = { content: [ROWS[0]], page: 0, size: 25, totalElements: 1, totalPages: 1 };
    else if (path === '/insurance-companies') body = [{ id: 'i', code: 'EG', name: 'Example General', category: 'GENERAL', status: 'ACTIVE' }];
    else if (path === '/customers/party-1/overview') body = { customer: CUSTOMER, policyCount: 1, renewalCount: 0, upcomingRenewals: [] };
    else if (path === '/parties/party-1') body = CUSTOMER;
    else if (path === '/parties/search') body = { content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 };
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { context, page, errors, st };
}

async function pick(page, label, option) {
  await page.getByRole('button', { name: new RegExp(label) }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
const noOverflow = async (page) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    // ---- list at desktop
    let s = await setup(browser); let { page } = s;
    await page.goto(base + '/claims');
    await page.getByRole('heading', { name: 'Claims', exact: true }).waitFor();
    await page.locator('table').getByText('CL-000001').waitFor();
    assert.match(await page.locator('p', { hasText: 'This month' }).first().innerText(), /5\s*received/);
    await page.getByRole('button', { name: /^Urgent 1$/ }).waitFor();          // counts only without search or filters
    await page.getByRole('button', { name: /^Overdue 1$/ }).waitFor();
    assert.equal(s.st.lists.at(-1).view, 'MINE');
    await page.locator('table').getByText('In process').waitFor();
    assert.equal(await page.getByPlaceholder('Claim, person, policy or insurer claim no.').count(), 1);
    // no ledger chips, handling or waiting-on controls, no "open insurer queries" toggle
    for (const gone of ['Approved unpaid', 'Payment failed', 'Discrepancy', 'Open insurer queries']) assert.equal(await page.getByText(gone).count(), 0);
    assert.match(await page.locator('p', { hasText: 'This month' }).first().innerText(), /2\s*settled/);
    assert.match(await page.locator('p', { hasText: 'This month' }).first().innerText(), /paid/);
    await page.locator('table').getByText(/Overdue · /).first().waitFor();
    await page.locator('table').getByText(/IST/).first().waitFor();
    await page.screenshot({ path: output + '/list-desktop.png' });
    // the Query raised chip lists open queries with their days open
    await page.getByRole('button', { name: /^Query raised 1$/ }).click();
    await page.waitForURL(/chip=QUERY_RAISED/);
    await page.locator('table').getByRole('columnheader', { name: 'Query', exact: true }).waitFor();
    await page.locator('table').getByTestId('query-days').getByText('4 days').waitFor();
    assert.equal(s.st.lists.at(-1).chip, undefined); assert.equal(s.st.lists.at(-1).openQuery, 'true');
    await page.getByLabel('Claim queue').getByRole('button', { name: /^All 3$/ }).click();
    await page.waitForFunction(() => !location.search.includes('chip='));
    await page.getByRole('searchbox', { name: 'Search claims' }).fill('Ravi');
    await page.waitForURL(/q=Ravi/);
    await page.locator('table').getByText('CL-000002').waitFor();
    await page.getByRole('button', { name: /^Urgent \d+$/ }).waitFor({ state: 'detached' });
    assert.equal(await page.getByRole('button', { name: 'Urgent', exact: true }).count(), 1);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.locator('table').getByText('CL-000001').waitFor();

    // filters sheet
    await page.getByRole('button', { name: 'More filters' }).click();
    await page.getByRole('button', { name: 'Motor', exact: true }).click();
    await page.getByRole('button', { name: 'Submitted to insurer' }).click();
    await page.getByRole('button', { name: 'Show claims' }).click();
    await page.waitForURL(/lobGroup=MOTOR/);
    await page.getByRole('button', { name: /More filters, 2 applied/ }).waitFor();
    await page.waitForTimeout(400);
    assert.equal(s.st.lists.at(-1).status, 'SUBMITTED');
    assert.equal(await page.getByText('Waiting on').count(), 0);
    // URL restore on reload
    await page.goto(base + '/claims?view=ALL&chip=URGENT&q=Asha&page=1&lob=PRIVATE_CAR&status=SUBMITTED&status=SETTLED');
    await page.getByRole('button', { name: /More filters, 2 applied/ }).waitFor();
    await page.getByText('Page 2 of 2').waitFor();
    const last = s.st.lists.at(-1);
    assert.equal(last.view, 'ALL'); assert.equal(last.chip, 'URGENT'); assert.equal(last.q, 'Asha'); assert.equal(last.page, '1'); assert.equal(last.lob, 'PRIVATE_CAR');
    assert.equal(await page.getByRole('button', { name: /^Urgent \d+$/ }).count(), 0);
    await page.goto(base + '/claims?page=abc');
    await page.locator('table').getByText('CL-000001').waitFor();

    // row opens the claim; Back returns to the list state
    await page.goto(base + '/claims?view=ALL');
    await page.locator('table').getByText('Asha Rao').first().click();
    await page.getByRole('heading', { name: 'CL-000001 · Asha Rao' }).waitFor();
    await page.getByText(/Next: Chase the surveyor/).waitFor();
    await page.locator('main').getByRole('link', { name: 'Claims' }).first().click();
    await page.waitForURL(/view=ALL/);
    // RowActions -> Assign sheet over the claim, closing returns to the list
    await page.getByRole('button', { name: 'Actions for CL-000001' }).first().click();
    await page.getByRole('menuitem', { name: 'Assign' }).click();
    await page.getByRole('heading', { name: 'Assign claim' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.has('do'), false);
    await page.getByRole('combobox').first().fill('Ot');
    await page.getByRole('option', { name: 'Otto Ops' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForURL(/\/claims\?view=ALL/);
    const assign = s.st.writes.find((w) => w.path === '/claims/c-1/assign');
    assert.deepEqual(assign.body, { version: 3, assigneeUserId: 'user-2' });

    // detail: tabs in the URL, stale banner, people tab
    await page.goto(base + '/claims/c-1');
    await page.getByRole('tab', { name: 'People & cover' }).click();
    await page.waitForURL(/tab=people/);
    await page.getByText('CAR-2002').first().waitFor();
    assert.equal(await page.getByText('People on the claim').count(), 0);
    await page.getByRole('tab', { name: 'Activity' }).click();
    await page.getByText('Claim recorded').waitFor();
    await page.waitForURL(/tab=activity/);
    await page.reload();
    await page.getByText('Claim recorded').waitFor();
    await page.goto(base + '/claims/c-1?tab=nonsense');
    await page.waitForFunction(() => !location.search.includes('tab='));
    await page.getByRole('button', { name: 'Next action' }).click();
    await page.getByRole('textbox', { name: 'Next action' }).fill('Send RC copy');
    s.st.stale = true;
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText(/changed while you were here/).waitFor();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Next action saved').waitFor();
    const next = s.st.writes.filter((w) => w.path === '/claims/c-1/next-action');
    assert.equal(next.length, 2); assert.equal(next[1].body.nextAction, 'Send RC copy'); assert.equal(typeof next[1].body.version, 'number');
    await page.goto(base + '/claims/missing');
    await page.getByText('This claim doesn’t exist or isn’t one you can see.').waitFor();
    await page.screenshot({ path: output + '/detail-desktop.png' });
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // ---- intake: new -> save draft -> resume -> create case (with a duplicate)
    s = await setup(browser); page = s.page; s.st.dupes = true;
    await page.goto(base + '/claims/new?policyId=p-1');
    await page.getByText('Policy CAR-2002').waitFor();
    // no cover refusal: a benefit the policy doesn’t list is still pickable, with a note
    assert.equal(await page.getByRole('radio', { name: /Third-party liability/ }).isDisabled(), false);
    await page.getByRole('radio', { name: /^Own damage/ }).click();
    await page.getByRole('radio', { name: 'Cashless', exact: true }).click();
    await page.getByLabel('Event date').fill(day(-3));
    await page.getByLabel('Event time (optional)').fill(day(-3) + 'T10:30');
    await page.getByLabel('What happened').fill('Hit a wall');
    await page.getByText('Reporting details (optional)').click();
    await pick(page, 'How it was reported', 'Phone');
    await page.getByLabel('Garage name').fill('City Garage');
    await page.screenshot({ path: output + '/intake-desktop.png' });
    s.st.fail422 = true;
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText('Describe what happened', { exact: true }).waitFor();
    await page.getByText('Name the garage').waitFor();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText('Draft saved').waitFor();
    await page.waitForURL(/\/claims\/c-new\/intake/);
    const posts = s.st.writes.filter((w) => w.method === 'POST' && w.path === '/claims');
    assert.equal(posts.length, 2);
    assert.notEqual(posts[0].key, posts[1].key);
    assert.ok(posts[1].key);
    const b = posts[1].body;
    assert.equal(b.policyId, 'p-1'); assert.equal(b.insuredItemId, 'item-1'); assert.equal(b.benefitCode, 'MOTOR_OWN_DAMAGE'); assert.equal(b.route, 'CASHLESS');
    assert.equal(b.channel, 'PHONE'); assert.equal(b.urgency, 'NORMAL'); assert.equal(b.eventDateUnknown, false); assert.equal(b.details.CLAIM_LOSS.values.garage_name, 'City Garage');
    assert.ok('version' in b === false);
    // resume: reload, edit, save changes by PUT with the version
    await page.reload();
    await page.getByLabel('Garage name').waitFor();
    assert.equal(await page.getByLabel('What happened').inputValue(), 'Hit a wall');
    await page.getByLabel('What happened').fill('Hit a wall at speed');
    await page.getByRole('button', { name: 'Record claim' }).click();
    await page.getByText('These claims may be the same episode').waitFor();
    const put = s.st.writes.find((w) => w.method === 'PUT');
    assert.equal(put.body.version, 0); assert.equal(put.body.description, 'Hit a wall at speed');
    await page.getByRole('button', { name: 'Different event → dismiss' }).click();
    await page.getByRole('textbox', { name: /Reason for CL-000001/ }).fill('Another day');
    await page.getByRole('button', { name: 'Record claim' }).click();
    await page.waitForURL(/\/claims\/c-new$/);
    const done = s.st.writes.filter((w) => w.path.startsWith('/claims/c-new/') && w.method === 'POST').map((w) => w.path.split('/').slice(3).join('/'));
    assert.deepEqual(done.slice(-2), ['complete', 'duplicates/c-1/dismiss']);
    assert.equal(s.st.writes.at(-1).body.reason, 'Another day');
    await page.getByText('Claim CL-000009 recorded').waitFor();

    // a claim needs an issued policy: no "policy not found" path, and nothing to save before one is chosen
    await page.goto(base + '/claims/new');
    await page.getByText('Search for the policy').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Policy not found' }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Save draft' }).count(), 0);
    await page.getByLabel('Find the policy').fill('nothing');
    await page.getByLabel('Find the policy').press('Enter');
    await page.getByText('No policy matches “nothing”').waitFor();
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // unsaved-changes guard
    s = await setup(browser); page = s.page;
    await page.goto(base + '/claims/new?policyId=p-1');
    await page.getByLabel('What happened').fill('x');
    await page.locator('main').getByRole('link', { name: 'Claims' }).first().click();
    await page.getByRole('heading', { name: 'Leave without saving?' }).waitFor();
    await page.getByRole('button', { name: 'Stay' }).click();
    assert.match(page.url(), /claims\/new/);
    await s.context.close();

    // entry points: policy sheet
    s = await setup(browser); page = s.page;
    await page.goto(base + '/policies/p-1');
    await page.getByRole('tab', { name: 'Claims' }).click();
    await page.getByRole('link', { name: 'CL-000001' }).waitFor();
    await page.getByRole('button', { name: /Record claim/ }).click();
    await page.waitForURL(/\/claims\/new\?policyId=p-1/);
    await s.context.close();

    // M1: a create whose answer is lost is replayed with the same key and body; then the edits go in by PUT
    s = await setup(browser); page = s.page; s.st.dropFirst = true;
    await page.goto(base + '/claims/new?policyId=p-1');
    await page.getByRole('radio', { name: /^Own damage/ }).click();
    await page.getByRole('radio', { name: 'Cashless', exact: true }).click();
    await page.getByLabel('What happened').fill('First version');
    await page.getByLabel('Garage name').fill('City Garage');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText(/Can.t reach the server/).waitFor();
    await page.getByLabel('What happened').fill('Second version');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText('Draft saved').waitFor();
    await page.waitForURL(/\/claims\/c-new\/intake/);
    const tries = s.st.writes.filter((w) => w.method === 'POST' && w.path === '/claims');
    assert.equal(tries.length, 2);
    assert.equal(tries[0].key, tries[1].key);
    assert.deepEqual(tries[1].body, tries[0].body);
    assert.equal(tries[1].body.description, 'First version');
    const replayPut = s.st.writes.find((w) => w.method === 'PUT');
    assert.equal(replayPut.body.description, 'Second version'); assert.equal(replayPut.body.version, 0);
    assert.equal(s.st.created, 1);
    // 409 inside the intake: the latest version replaces what was typed
    await page.getByLabel('What happened').fill('Typed over');
    s.st.staleIntake = true;
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText(/changed while you were here. Your changes were replaced/).waitFor();
    await page.waitForFunction(() => document.getElementById('claim-description').value === 'Second version');
    await page.getByLabel('What happened').fill('After refresh');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText('Draft saved').last().waitFor();
    assert.equal(s.st.writes.filter((w) => w.method === 'PUT').at(-1).body.description, 'After refresh');
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // M2: a resumed draft keeps its details when the benefit form cannot load
    s = await setup(browser); page = s.page;
    s.st.claims['c-new'] = fullClaim(row({ id: 'c-new', reference: 'CL-000009', intakeState: 'DRAFT', status: undefined }), { version: 2, details: { CLAIM_LOSS: { values: { garage_name: 'Saved Garage' } } }, allowedActions: ['EDIT', 'COMPLETE', 'DELETE'] });
    await page.route('**/api/v1/claim-forms/**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'Form service down' }) }));
    await page.goto(base + '/claims/c-new/intake');
    await page.getByText(/Saving is paused/).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Save draft' }).isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: 'Record claim' }).isDisabled(), true);
    await page.getByRole('button', { name: 'Try again' }).waitFor();
    await s.context.close();

    // roles: report only, and handler without assign
    s = await setup(browser, 1440, ['claim:read', 'claim:report', 'policy:read']); page = s.page; s.st.allowed = ['LOG_CONTACT'];
    await page.goto(base + '/claims?view=ALL');
    await page.locator('table').getByText('CL-000001').waitFor();
    await page.getByRole('button', { name: 'Actions for CL-000001' }).click();
    await page.getByRole('menuitem', { name: 'Log contact' }).waitFor();
    assert.equal(await page.getByRole('menuitem').count(), 1);
    await page.keyboard.press('Escape');
    await page.goto(base + '/claims/c-1');
    await page.getByRole('heading', { name: 'CL-000001 · Asha Rao' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Assign' }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Next action' }).count(), 0);
    await page.getByRole('button', { name: 'Log contact' }).waitFor();
    await page.goto(base + '/claims/c-1?do=assign');
    await page.getByText('You can’t do that on this claim.').waitFor();
    await s.context.close();
    s = await setup(browser, 1440, ['claim:read', 'claim:report', 'claim:handle', 'policy:read']); page = s.page;
    await page.goto(base + '/claims?view=ALL');
    await page.locator('table').getByText('CL-000002').waitFor();
    await page.getByRole('button', { name: 'Actions for CL-000002' }).click();
    await page.getByRole('menuitem', { name: 'Assign to me' }).waitFor();
    assert.equal(await page.getByRole('menuitem', { name: 'Assign', exact: true }).count(), 0);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Actions for CL-000001' }).click();   // already mine
    await page.getByRole('menuitem', { name: 'Set next action' }).waitFor();
    assert.equal(await page.getByRole('menuitem', { name: /Assign/ }).count(), 0);
    await s.context.close();

    // Customer 360 Claims tab, and back from the claim
    s = await setup(browser); page = s.page;
    await page.goto(base + '/customers/party-1?tab=claims');
    await page.getByRole('link', { name: 'CL-000001' }).click();
    await page.getByRole('heading', { name: 'CL-000001 · Asha Rao' }).waitFor();
    await page.locator('main').getByRole('link', { name: 'Customer' }).first().click();
    await page.waitForURL(/\/customers\/party-1\?tab=claims/);
    assert.equal(s.st.lists.at(-1).customerPartyId, 'party-1');
    await page.getByRole('link', { name: 'Record claim' }).click();
    await page.waitForURL(/\/claims\/new\?customerId=party-1/);
    // policy sheet claims tab: open a claim, back returns to the policy
    await page.goto(base + '/policies/p-1');
    await page.getByRole('tab', { name: 'Claims' }).click();
    await page.getByRole('link', { name: 'CL-000001' }).click();
    await page.getByRole('heading', { name: 'CL-000001 · Asha Rao' }).waitFor();
    await page.locator('main').getByRole('link', { name: 'Policy' }).first().click();
    await page.waitForURL(/\/policies\/p-1/);
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // ---- the record flow: insurer update with letters -> raise and resolve a query -> track
    s = await setup(browser); page = s.page; const flow = s.st.flow;
    await page.goto(base + '/claims/c-9');
    await page.getByRole('heading', { name: 'CL-000010 · Asha Rao' }).waitFor();
    await page.getByText('No insurer or TPA update recorded yet').waitFor();
    for (const name of ['Overview', 'Documents', 'Queries', 'People & cover', 'Activity']) await page.getByRole('tab', { name, exact: true }).waitFor();
    assert.equal(await page.getByRole('tab').count(), 5);
    await page.getByRole('button', { name: 'Record insurer update' }).click();
    await page.getByRole('heading', { name: 'Record insurer update' }).waitFor();
    for (const section of ['Status', 'Source', 'Numbers', 'Dates', 'Amounts', 'Letters', 'Note']) await page.getByRole('region', { name: section, exact: true }).waitFor();
    await page.getByRole('button', { name: /Status reported/ }).click();
    assert.equal(await page.getByRole('option', { name: 'Query raised' }).count(), 0);
    await page.getByRole('option', { name: 'Cashless approved (AL issued)', exact: true }).click();
    await page.getByText(/AL issued = Cashless approved/).waitFor();
    await page.getByLabel('Insurer claim number').fill('IC-2026-9');
    await page.getByLabel('Registered on').fill(day(-5));
    await page.getByLabel('Approved on').fill(day(-3));
    await page.getByLabel('Approved', { exact: true }).fill('50000');
    await page.getByLabel('Paid to date').fill('0');
    await page.getByRole('checkbox', { name: /d1\.pdf/ }).check();
    await page.getByLabel('Update note').fill('Authorisation letter received');
    await page.screenshot({ path: output + '/update-sheet-desktop.png' });
    flow.stale = true;
    await page.getByRole('button', { name: 'Save update' }).click();
    await page.getByText(/Your entries are kept/).waitFor();
    assert.equal(await page.getByLabel('Insurer claim number').inputValue(), 'IC-2026-9');
    await page.getByRole('button', { name: 'Save update' }).click();
    await page.getByText('Insurer update recorded').waitFor();
    const updates = s.st.writes.filter((w) => w.path === '/claims/c-9/insurer-update');
    assert.equal(updates.length, 2);
    const first = updates[1].body;
    assert.equal(first.status, 'APPROVED'); assert.equal(first.insurerClaimNumber, 'IC-2026-9'); assert.equal(first.registeredOn, day(-5)); assert.equal(first.approvedOn, day(-3));
    assert.equal(Number(first.approvedAmount), 50000); assert.equal(first.paidAmount !== undefined && Number(first.paidAmount) === 0, true);
    assert.equal(first.claimedAmount, undefined); assert.equal(first.settledAmount, undefined); assert.deepEqual(first.documentIds, ['f-d1']); assert.equal(first.version, 3);
    await page.getByText('Cashless approved (AL issued)').first().waitFor();
    await page.getByText('Not provided').first().waitFor();            // claimed was never reported: not zero
    await page.getByText(/Letters:.*d1\.pdf/).waitFor();
    await page.getByText('IC-2026-9').first().waitFor();

    // a second statement: dates are checked first, a letter is uploaded and put on the claim before the update names it
    await page.getByRole('button', { name: 'Record insurer update' }).click();
    await page.getByRole('heading', { name: 'Record insurer update' }).waitFor();
    assert.equal(await page.getByLabel('Insurer claim number').inputValue(), 'IC-2026-9');
    assert.equal(await page.getByLabel('Registered on').inputValue(), day(-5));
    await page.getByRole('button', { name: /Status reported/ }).click();
    await page.getByRole('option', { name: 'Settled', exact: true }).click();
    await page.getByLabel('Settled on').fill(day(-6));
    await page.getByLabel('Update note').fill('Settled in full');
    await page.getByRole('button', { name: 'Save update' }).click();
    await page.getByText('Settled can’t be before registered').waitFor();
    assert.equal(s.st.writes.filter((w) => w.path === '/claims/c-9/insurer-update').length, 2);
    await page.getByLabel('Settled on').fill(day(-1));
    await page.getByLabel('Settled', { exact: true }).fill('50000');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'decision.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
    await page.getByText('decision.pdf', { exact: true }).waitFor();
    assert.match(s.st.uploadBody, /CASHLESS_AUTHORISATION_LETTER/);
    await page.getByRole('button', { name: 'Save update' }).click();
    await page.getByRole('heading', { name: 'Record insurer update' }).waitFor({ state: 'detached' });
    const attached = s.st.writes.filter((w) => w.path === '/claims/c-9/documents');
    assert.equal(attached.length, 1); assert.equal(attached[0].body.documentId, 'up-file-1');
    const second = s.st.writes.filter((w) => w.path === '/claims/c-9/insurer-update').at(-1).body;
    assert.equal(second.version, attached[0].body.version + 1);
    assert.deepEqual(second.documentIds, ['up-file-1']); // letters are not carried over from the previous update
    assert.equal(second.status, 'SETTLED');
    // the insurer's earlier statement is what the next sheet starts from; Query raised is never an option there

    // documents: a plain list; the picker offers suggested types first
    await page.getByRole('tab', { name: 'Documents' }).click();
    await page.getByRole('list', { name: 'Documents' }).getByText('letter.pdf').waitFor();
    await page.getByRole('button', { name: 'Add document' }).click();
    await page.getByRole('combobox', { name: /Kind of document/ }).click();
    await page.getByText('Suggested for this claim').waitFor();
    await page.getByText('Other document types').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Cancel' }).click();

    // queries: nothing asked is refused; raise with a suggested type and words
    await page.getByRole('tab', { name: 'Queries' }).click();
    await page.getByText('No queries').waitFor();
    await page.getByRole('button', { name: 'Raise query' }).click();
    await page.getByRole('heading', { name: 'Raise insurer query' }).waitFor();
    await page.getByText('Suggested for this claim').waitFor();
    await page.getByRole('button', { name: /Show all \(15\)/ }).waitFor();
    await page.getByRole('button', { name: 'Record query' }).click();
    await page.getByText('Choose the documents asked for or write what the insurer asked').waitFor();
    assert.equal(s.st.writes.filter((w) => w.path === '/claims/c-9/queries' && w.method === 'POST').length, 0);
    await page.getByRole('checkbox', { name: 'Discharge summary' }).check();
    await page.getByLabel('What else was asked').fill('Cause of illness');
    await page.getByLabel(/Insurer’s query reference/).fill('QRY-9');
    await page.getByRole('button', { name: 'Record query' }).click();
    await page.getByText('Query recorded').waitFor();
    const raised = s.st.writes.find((w) => w.path === '/claims/c-9/queries').body;
    assert.deepEqual(raised.documentsAsked, ['DISCHARGE_SUMMARY']); assert.equal(raised.askedText, 'Cause of illness'); assert.equal(raised.insurerRef, 'QRY-9'); assert.equal(raised.raisedOn, day(0));
    await page.getByTestId('query-card').getByText('Discharge summary · Cause of illness').waitFor();
    await page.getByTestId('query-card').getByText('Open', { exact: true }).waitFor();
    await page.getByText('Query raised').first().waitFor();
    await page.getByRole('tab', { name: 'Overview' }).click();
    await page.getByRole('heading', { name: 'Open insurer query' }).waitFor();

    // resolve with a letter from the claim's documents
    await page.getByRole('tab', { name: 'Queries' }).click();
    await page.getByRole('button', { name: 'Resolve', exact: true }).click();
    await page.getByRole('heading', { name: 'Resolve query' }).waitFor();
    await page.getByRole('button', { name: 'Resolve query' }).click();
    await page.getByText('Write what was sent in reply').waitFor();
    await page.getByRole('checkbox', { name: /letter\.pdf/ }).check();
    await page.getByLabel('Note').fill('Sent the discharge summary');
    await page.getByRole('button', { name: 'Resolve query' }).click();
    await page.getByText('Query resolved').first().waitFor();
    const resolved = s.st.writes.find((w) => /\/resolve$/.test(w.path)).body;
    assert.equal(resolved.resolvedOn, day(0)); assert.deepEqual(resolved.documentIds, ['up-file-1']); assert.equal(resolved.note, 'Sent the discharge summary');
    await page.getByTestId('query-card').getByText('Resolved', { exact: true }).waitFor();
    await page.getByText('In process').first().waitFor();

    // track: status chips, actor, time since the previous step, the replaced statement on demand
    await page.getByRole('tab', { name: 'Activity' }).click();
    await page.getByText('Claim recorded').waitFor();
    for (const chip of ['Query resolved', 'Query raised', 'Settled', 'Cashless approved (AL issued)']) await page.getByRole('listitem').getByText(chip, { exact: true }).first().waitFor();
    assert.ok((await page.getByText(/ later$| later/).count()) > 0);
    await page.getByText('Claims Agent').first().waitFor();
    await page.getByText('Previous statement').first().click();
    await page.getByText('Status: Cashless approved (AL issued)').waitFor();
    await page.screenshot({ path: output + '/track-desktop.png' });
    assert.deepEqual(s.errors, []);
    await s.context.close();


    // ---- WP-B2: outcome details, suggested policy actions, supplementary claims
    // Motor OD settled as a total loss -> outcome saved (REFERENCE as {id}) -> banner -> the cancellation sheet opens prefilled
    s = await setup(browser); page = s.page;
    await page.goto(base + '/claims/c-9');
    await page.getByRole('heading', { name: 'CL-000010 · Asha Rao' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Review cancellation' }).count(), 0);
    await page.getByRole('button', { name: 'Record insurer update' }).click();
    await page.getByRole('region', { name: 'Outcome details', exact: true }).waitFor();
    assert.ok(s.st.formCalls.some((c) => c.benefit === 'MOTOR_OWN_DAMAGE' && c.section === 'OUTCOME'));
    assert.ok(s.st.formCalls.every((c) => c.stage === null), 'the old stage param is gone');
    assert.equal(await page.getByText(/Set next action: Hearing on/).count(), 0);
    await pick(page, 'Status reported', 'Settled');
    await page.getByRole('combobox', { name: 'Settlement basis' }).click();
    await page.getByRole('option', { name: 'Total loss', exact: true }).click();
    await page.getByLabel('IDV paid').fill('450000');
    await page.getByLabel('Update note').fill('Total loss settlement received');
    await page.getByRole('button', { name: 'Save update' }).click();
    await page.getByRole('heading', { name: 'Record insurer update' }).waitFor({ state: 'detached' });
    const od = s.st.writes.find((w) => w.path === '/claims/c-9/insurer-update').body;
    assert.deepEqual(od.outcome.SETTLEMENT.values.settlement_basis, { id: 'TOTAL_LOSS' });
    assert.equal(od.outcome.SETTLEMENT.values.idv_paid, '450000');
    assert.equal('setNextActionFromHearing' in od, false);
    await page.getByRole('heading', { name: 'Cancel policy (total loss)' }).waitFor();
    // the outcome is part of the latest update, grouped under its section label, and in the Track
    const group = page.getByTestId('outcome-group');
    await group.getByText('Settlement', { exact: true }).waitFor();
    await group.getByText('Total loss', { exact: true }).waitFor();
    await group.getByText('₹4,50,000').waitFor();
    // the next update starts from the previous outcome
    await page.getByRole('button', { name: 'Record insurer update' }).click();
    await page.getByRole('region', { name: 'Outcome details', exact: true }).waitFor();
    await page.getByLabel('IDV paid').waitFor();
    assert.match(await page.getByLabel('IDV paid').inputValue(), /4,?50,?000/);
    await page.waitForFunction(() => document.querySelector('input[role=combobox]') && [...document.querySelectorAll('input[role=combobox]')].some((i) => i.value === 'Total loss'));
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('button', { name: 'Review cancellation' }).click();
    await page.getByRole('heading', { name: 'Cancel or exit' }).waitFor();
    await page.getByRole('button', { name: /Reason/ }).filter({ hasText: 'Total loss' }).waitFor();
    assert.equal(await page.getByLabel('Note').inputValue(), 'Total loss settled on claim CL-000010');
    assert.equal(s.st.writes.filter((w) => w.path === '/policies/p-1/servicing-requests').length, 0, 'nothing is saved until confirmed');
    await page.getByRole('button', { name: /Received by/ }).click();
    await page.getByRole('option').first().click();
    await page.getByRole('button', { name: 'Save request' }).click();
    await page.getByRole('heading', { name: 'Cancel or exit' }).waitFor({ state: 'detached' });
    const cancel = s.st.writes.find((w) => w.path === '/policies/p-1/servicing-requests').body;
    assert.equal(cancel.kind, 'CANCELLATION'); assert.equal(cancel.reasonCode, 'TOTAL_LOSS'); assert.equal(cancel.requestedEffectiveOn, '2026-10-30'); assert.match(cancel.note, /CL-000010/);
    await page.getByRole('heading', { name: 'Cancel policy (total loss)' }).waitFor({ state: 'detached' });
    await page.getByRole('tab', { name: 'Activity' }).click();
    await page.getByText('Settlement basis: Total loss').first().waitFor();
    assert.deepEqual(s.errors, []);

    // supplementary: the intake opens for the same policy, insured and benefit; the new claim is linked automatically
    await page.goto(base + '/claims/c-9');
    await page.getByRole('heading', { name: 'CL-000010 · Asha Rao' }).waitFor();
    await page.getByRole('button', { name: 'Actions for CL-000010' }).click();
    await page.getByRole('menuitem', { name: 'Record supplementary claim' }).click();
    await page.waitForURL(/\/claims\/new\?.*supplementOf=c-9/);
    await page.getByLabel('What happened').fill('Extra repair bill');
    await page.getByRole('button', { name: /Record claim/ }).click();
    await page.waitForURL(/\/claims\/c-new$/);
    const sup = s.st.writes.find((w) => w.path === '/claims' && w.method === 'POST').body;
    assert.equal(sup.policyId, 'p-1'); assert.equal(sup.insuredItemId, 'item-1'); assert.equal(sup.benefitCode, 'MOTOR_OWN_DAMAGE');
    const link = s.st.writes.find((w) => w.path === '/claims/c-new/links').body;
    assert.equal(link.linkedClaimId, 'c-9'); assert.equal(link.kind, 'SUPPLEMENTARY'); assert.equal(link.reason, 'Supplementary to CL-000010'); assert.equal(typeof link.version, 'number');
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // Life death settled -> banner -> the life status sheet opens prefilled; the claimant section is data-driven
    s = await setup(browser); page = s.page;
    await page.goto(base + '/claims/c-8');
    await page.getByRole('heading', { name: 'CL-000008 · Asha Rao' }).waitFor();
    await page.getByText('Claimant name').first().waitFor();
    await page.getByTestId('outcome-group').getByText('₹25,00,000').waitFor();
    await page.getByRole('heading', { name: 'Record death on the policy' }).waitFor();
    await page.getByRole('button', { name: 'Review status' }).click();
    await page.getByRole('heading', { name: 'Record insurer status' }).waitFor();
    await page.getByRole('button', { name: /^Status/ }).filter({ hasText: 'Terminated on death' }).waitFor();
    assert.equal(await page.getByLabel(/Insurer.s reference/).inputValue(), 'IC-LIFE-1');
    assert.equal(await page.getByLabel('Note').inputValue(), 'Death claim settled');
    assert.equal(s.st.writes.filter((w) => w.path === '/policies/p-1/life-status').length, 0);
    await page.getByRole('button', { name: 'Save status' }).click();
    await page.getByRole('heading', { name: 'Record insurer status' }).waitFor({ state: 'detached' });
    const life = s.st.writes.find((w) => w.path === '/policies/p-1/life-status').body;
    assert.deepEqual(life, { expectedCurrent: 'IN_FORCE', status: 'TERMINATED_ON_DEATH', effectiveOn: '2026-10-30', insurerReference: 'IC-LIFE-1', note: 'Death claim settled' });
    await page.getByRole('heading', { name: 'Record death on the policy' }).waitFor({ state: 'detached' });
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // Motor third party: the hearing checkbox shows only with a date, and a server error lands on the field
    s = await setup(browser); page = s.page; s.st.hearing422 = true;
    await page.goto(base + '/claims/c-7');
    await page.getByRole('heading', { name: 'CL-000007 · Asha Rao' }).waitFor();
    await page.getByRole('button', { name: 'Record insurer update' }).click();
    await page.getByRole('region', { name: 'Outcome details', exact: true }).waitFor();
    assert.equal(await page.getByRole('switch').count(), 0);
    await page.getByLabel('Next hearing on').fill(day(10));
    await page.getByRole('switch', { name: /Set next action: Hearing on/ }).waitFor();
    assert.equal(await page.getByRole('switch', { name: /Set next action: Hearing on/ }).getAttribute('aria-checked'), 'true');
    await page.getByLabel('Update note').fill('Hearing listed');
    await page.getByRole('button', { name: 'Save update' }).click();
    await page.getByText('Hearing date can’t be in the past').waitFor();
    await page.getByRole('button', { name: 'Save update' }).click();
    await page.getByRole('heading', { name: 'Record insurer update' }).waitFor({ state: 'detached' });
    const tp = s.st.writes.filter((w) => w.path === '/claims/c-7/insurer-update');
    assert.equal(tp.length, 2); assert.equal(tp[1].body.setNextActionFromHearing, true); assert.equal(tp[1].body.outcome.COURT.values.next_hearing_on, day(10));
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // ---- a handler with nothing in My cases lands on the first non-empty view; a past record has no handler, not "Unassigned"
    s = await setup(browser); page = s.page;
    s.st.summary = { mine: 0, unassigned: 0 };
    s.st.extraRows = [row({ id: 'c-4', reference: 'CL-000004', status: 'SETTLED', entryMode: 'HISTORICAL', customerName: 'Old Record', handlerUserId: undefined, handlerName: undefined,
      nextAction: undefined, nextActionDueAt: undefined, urgency: 'NORMAL' })];
    await page.goto(base + '/claims');
    await page.locator('table').getByText('CL-000004').waitFor();
    assert.equal(s.st.lists.at(-1).view, 'ALL');
    assert.equal(s.st.lists.some((l) => l.view === 'MINE'), false, 'the empty My cases list is never fetched');
    assert.equal(new URL(page.url()).searchParams.has('view'), false);
    await page.locator('tr', { hasText: 'CL-000004' }).getByText('No handler').waitFor();
    await page.locator('tr', { hasText: 'CL-000002' }).getByText('Unassigned').waitFor();
    // a named tab is kept, even when empty
    await page.goto(base + '/claims?view=MINE');
    await page.locator('table').getByText('CL-000001').waitFor();
    assert.equal(s.st.lists.at(-1).view, 'MINE');
    const allList = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/claims' && new URL(r.url()).searchParams.get('view') === 'ALL');
    await page.getByLabel('View').getByRole('button', { name: /^All/ }).click();
    await page.waitForURL(/view=ALL/);
    await allList;
    assert.equal(s.st.lists.at(-1).view, 'ALL');
    assert.deepEqual(s.errors, []);
    await s.context.close();

    // ---- phone
    s = await setup(browser, 390); page = s.page;
    await page.goto(base + '/claims');
    await page.locator('ul').getByText(/CL-000001/).first().waitFor();
    await page.getByTestId('query-days').getByText('Query open 4 days').waitFor();
    await noOverflow(page);
    await page.screenshot({ path: output + '/list-phone.png' });
    await page.locator('ul').getByText(/CL-000001/).first().click();
    await page.getByRole('heading', { name: 'CL-000001 · Asha Rao' }).waitFor();
    await page.waitForTimeout(300);
    await noOverflow(page);
    await page.screenshot({ path: output + '/detail-phone.png' });
    await page.goto(base + '/claims/new?policyId=p-1');
    await page.getByText('Policy CAR-2002').waitFor();
    await noOverflow(page);
    await page.screenshot({ path: output + '/intake-phone.png', fullPage: true });
    // the record flow at 390px: the claim page, the update sheet, the queries tab, the track
    await page.goto(base + '/claims/c-9');
    await page.getByRole('heading', { name: 'CL-000010 · Asha Rao' }).waitFor();
    await noOverflow(page);
    await page.getByRole('button', { name: 'Record insurer update' }).click();
    await page.getByRole('heading', { name: 'Record insurer update' }).waitFor();
    await noOverflow(page);
    const box = await page.getByRole('dialog').boundingBox();
    assert.ok(box.width <= 390 + 1, 'the update sheet fits the phone');
    await page.getByRole('region', { name: 'Letters', exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: output + '/update-sheet-phone.png' });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('tab', { name: 'Queries' }).click();
    await page.getByRole('button', { name: 'Raise query' }).click();
    await page.getByRole('heading', { name: 'Raise insurer query' }).waitFor();
    await noOverflow(page);
    await page.screenshot({ path: output + '/raise-sheet-phone.png' });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('tab', { name: 'Activity' }).click();
    await page.getByText('Claim recorded').waitFor();
    await noOverflow(page);
    assert.deepEqual(s.errors, []);
    await s.context.close();
    console.log('claims browser checks passed');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
