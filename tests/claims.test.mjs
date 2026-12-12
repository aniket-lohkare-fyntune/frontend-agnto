import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CLAIM_STATUS, CASHLESS_APPROVED, chipOptions, claimStatusName, coverLine, dueState, filterCount, filtersToParams, isEnded, isUnfiltered, istDateTime, listQuery, monthItems,
  nextActionLine, parseFilters, eventChip, LEGACY_STATUS_HINT, statusOptions, statusLabel, statusText, statusTone, backTarget,
} from '../src/features/claims/labels.ts';
import { buildBody, chooseDetails, reporterProblem, valuesFromClaim } from '../src/features/claims/intakeModel.ts';
import {
  amountProblem, askedLine, buildInsurerUpdateBody, dateProblems, insurerAmount, insurerMoneyLine, insurerUpdateDefaults, letterChoices,
  orderQueries, previousStatement, raiseProblem, sincePrevious, splitTypes, statementLines,
} from '../src/features/claims/insurerModel.ts';
import { documentTitle, isLowering, sensitivityChoices, visibleDocuments } from '../src/features/claims/documentModel.ts';

test('an unknown amount is told apart from zero and nothing is inferred', () => {
  assert.equal(insurerAmount(undefined), 'Not provided');
  assert.equal(insurerAmount(0), '₹0');
  assert.equal(insurerMoneyLine({ paidAmount: 0 }), 'Paid ₹0');
  assert.equal(insurerMoneyLine({ approvedAmount: 100000, settledAmount: 80000, paidAmount: 75000 }), 'Approved ₹1,00,000 · Settled ₹80,000 · Paid ₹75,000');
  assert.equal(insurerMoneyLine(), '');
});

test('statusNamesFollowTheLegacyMapping', () => {
  assert.deepEqual(Object.values(CLAIM_STATUS), ['Intimated', 'Documents pending', 'Submitted to insurer', 'In process', 'Query raised', 'Approved', 'Partly settled', 'Settled', 'Rejected / repudiated', 'Withdrawn']);
  assert.equal(claimStatusName('APPROVED', 'CASHLESS'), CASHLESS_APPROVED);
  assert.equal(claimStatusName('APPROVED', 'REIMBURSEMENT'), 'Approved');
  assert.equal(statusLabel({ intakeState: 'COMPLETE', status: 'APPROVED', route: 'CASHLESS' }), 'Cashless approved (AL issued)');
  assert.equal(isEnded('SETTLED'), true); assert.equal(isEnded('REJECTED'), true); assert.equal(isEnded('WITHDRAWN'), true); assert.equal(isEnded('UNDER_REVIEW'), false);
});

test('draftsSayDraftAndOthersTheirClaimStatus', () => {
  assert.equal(statusLabel({ intakeState: 'DRAFT' }), 'Draft');
  assert.equal(statusLabel({ intakeState: 'DRAFT', status: 'SETTLED' }), 'Draft');
  assert.equal(statusLabel({ intakeState: 'COMPLETE', status: 'UNDER_REVIEW' }), 'In process');
  assert.equal(statusTone({ intakeState: 'COMPLETE', status: 'REJECTED' }), 'danger');
  assert.equal(statusTone({ intakeState: 'COMPLETE', status: 'SETTLED' }), 'success');
  assert.equal(statusTone({ intakeState: 'DRAFT' }), 'neutral');
});

test('dueStateIsOverdueTodayOrLater', () => {
  const now = new Date('2026-11-08T10:00:00Z');
  assert.equal(dueState(undefined, now), 'none');
  assert.equal(dueState('2026-11-08T09:00:00Z', now), 'overdue');
  assert.equal(dueState('2026-11-08T12:00:00Z', now), 'today');
  assert.equal(dueState('2026-11-09T12:00:00Z', now), 'later');
  // 19:00 UTC is already the next day in India.
  assert.equal(dueState('2026-11-08T19:00:00Z', now), 'later');
});

test('timesAreShownInIstWithTheZoneSaid', () => {
  const text = istDateTime('2026-11-08T11:00:00Z');
  assert.match(text, /^8 Nov 2026, 4:30 pm IST$/i);
  assert.equal(istDateTime(undefined), '—');
  assert.equal(nextActionLine({}), 'No next action set');
  assert.match(nextActionLine({ nextAction: 'Collect RC', nextActionDueAt: '2026-11-08T11:00:00Z' }), /^Collect RC · due 8 Nov 2026, 4:30 pm IST$/i);
});

test('copyableStatusTextIsPlainLanguageAndNeverCopiesInternalNotes', () => {
  const claim = { reference: 'CL-000123', status: 'UNDER_REVIEW', intakeState: 'COMPLETE', insuredItemName: 'Asha Rao', policySnapshot: { policyNumber: 'P-77' },
    nextAction: 'Chase Rao about the unpaid fee, he is difficult' };
  const text = statusText(claim);
  assert.equal(text, 'Claim CL-000123 for Asha Rao under policy P-77 is recorded as in process with the insurer.');
  assert.ok(!text.includes('difficult') && !text.includes('Chase'));
  assert.match(statusText({ ...claim, status: 'QUERY_RAISED' }), /query raised by the insurer/);
  assert.match(statusText({ ...claim, intakeState: 'DRAFT' }), /not recorded yet\.$/);
});

test('backGoesOnlyToTheScreensAClaimIsOpenedFrom', () => {
  assert.deepEqual(backTarget('/claims?view=ALL'), { to: '/claims?view=ALL', label: 'Claims' });
  assert.deepEqual(backTarget('/policies/p-1'), { to: '/policies/p-1', label: 'Policy' });
  assert.deepEqual(backTarget('/customers/c-1?tab=claims'), { to: '/customers/c-1?tab=claims', label: 'Customer' });
  assert.deepEqual(backTarget('https://evil.example'), { to: '/claims', label: 'Claims' });
  assert.deepEqual(backTarget('/claimsX'), { to: '/claims', label: 'Claims' });
  assert.deepEqual(backTarget(undefined), { to: '/claims', label: 'Claims' });
});

const VALUES = { lob: '', customer: null, policyHint: ' Policy 77 ', insuredItemId: '', benefitCode: 'MOTOR_OWN_DAMAGE', route: 'CASHLESS', eventOn: '2026-11-01', eventDateUnknown: false,
  eventAt: '', reportedAt: '2026-11-08T05:00:00.000Z', channel: 'PHONE', urgent: false, description: '  Hit a wall ', reporterKind: 'OTHER', reporterName: 'Raj', reporterMobile: '', reporterRelation: 'Friend' };
const KEYS = ['policyId', 'insuredItemId', 'customerPartyId', 'policyHint', 'lob', 'benefitCode', 'route', 'eventOn', 'eventAt', 'eventDateUnknown', 'reportedAt', 'channel',
  'reporterPartyId', 'reporterName', 'reporterMobile', 'reporterRelation', 'urgency', 'description', 'details'];

test('intakeBodyAlwaysCarriesEveryKeyAndNullsWhatIsBlank', () => {
  const b = buildBody({ ...VALUES, lob: 'PRIVATE_CAR' }, { details: null });
  assert.deepEqual(Object.keys(b).sort(), [...KEYS].sort());
  assert.equal(b.policyId, null); assert.equal(b.insuredItemId, null); assert.equal(b.customerPartyId, null);
  assert.equal(b.policyHint, 'Policy 77'); assert.equal(b.description, 'Hit a wall'); assert.equal(b.reporterMobile, null);
  assert.equal(b.urgency, 'NORMAL'); assert.equal(b.eventAt, null); assert.equal(b.lob, 'PRIVATE_CAR');
  const policy = { id: 'p-1', lob: 'HEALTH', customerPartyId: 'cust' };
  const linked = buildBody({ ...VALUES, policyHint: 'ignored', customer: { id: 'x' }, urgent: true }, { policy, details: null });
  assert.equal(linked.policyId, 'p-1'); assert.equal(linked.lob, 'HEALTH'); assert.equal(linked.policyHint, null); assert.equal(linked.customerPartyId, null); assert.equal(linked.urgency, 'URGENT');
  // Channel is optional: blank is sent as null and the server records OTHER.
  assert.equal(buildBody({ ...VALUES, channel: '' }, { details: null }).channel, null);
});

test('anUnknownEventDateClearsTheDateAndTime', () => {
  const b = buildBody({ ...VALUES, eventDateUnknown: true, eventAt: '2026-11-01T05:00:00.000Z' }, { details: null });
  assert.equal(b.eventOn, null); assert.equal(b.eventAt, null); assert.equal(b.eventDateUnknown, true);
});

test('thePolicyholderIsSentAsThePartyAloneAndOthersAsTypedText', () => {
  const holder = buildBody({ ...VALUES, reporterKind: 'POLICYHOLDER', reporterName: 'typed', reporterMobile: '999', reporterRelation: 'x', customer: { id: 'cust-1' }, lob: 'HEALTH' }, { details: null });
  assert.equal(holder.reporterPartyId, 'cust-1'); assert.equal(holder.reporterName, null); assert.equal(holder.reporterMobile, null); assert.equal(holder.reporterRelation, null);
  const other = buildBody(VALUES, { details: null });
  assert.equal(other.reporterPartyId, null); assert.equal(other.reporterName, 'Raj');
  assert.match(reporterProblem({ reporterKind: 'POLICYHOLDER', customer: null }, false), /customer/);
  assert.equal(reporterProblem({ reporterKind: 'POLICYHOLDER', customer: null }, true), undefined);
  assert.equal(reporterProblem({ reporterKind: 'POLICYHOLDER', customer: { id: 'c' } }, false), undefined);
  assert.equal(reporterProblem({ reporterKind: 'OTHER', customer: null }, false), undefined);
});

test('aSaveNeverWipesTheSavedDetails', () => {
  const saved = { CLAIM_LOSS: { values: { garage_name: 'City Garage' } } };
  assert.equal(chooseDetails(undefined, saved), saved);
  const fresh = { CLAIM_LOSS: { values: { garage_name: 'New' } } };
  assert.equal(chooseDetails(fresh, saved), fresh);
  assert.equal(chooseDetails(undefined, undefined), null);
  assert.equal(chooseDetails(undefined, null), null);
  assert.equal(chooseDetails(undefined, saved, { chosen: 'A', saved: 'A' }), saved);
  assert.equal(chooseDetails(undefined, saved, { chosen: 'B', saved: 'A' }), null);
  assert.equal(chooseDetails(fresh, saved, { chosen: 'B', saved: 'A' }), fresh);
});

test('aClaimBecomesFormValuesAndBack', () => {
  const claim = { lob: 'PRIVATE_CAR', customerPartyId: 'cust', customerName: 'Asha', policyHint: 'h', insuredItemId: 'i', benefitCode: 'MOTOR_THEFT', route: 'CASHLESS', eventOn: '2026-11-01',
    eventDateUnknown: false, reportedAt: '2026-11-08T05:00:00Z', channel: 'PHONE', urgency: 'URGENT', description: 'd', reporterPartyId: 'cust', reporterName: 'Asha' };
  const v = valuesFromClaim(claim, VALUES);
  assert.equal(v.urgent, true); assert.equal(v.reporterKind, 'POLICYHOLDER'); assert.deepEqual(v.customer, { id: 'cust', text: 'Asha' });
  assert.equal(valuesFromClaim(undefined, VALUES), VALUES);
  const blank = valuesFromClaim({ eventDateUnknown: true }, VALUES);
  assert.equal(blank.reporterKind, 'OTHER'); assert.equal(blank.eventOn, ''); assert.equal(blank.reportedAt, VALUES.reportedAt);
});

const SUMMARY = { total: 12, needsAction: 5, urgent: 2, overdue: 1, queryRaised: 3, unassignedInView: 2, mine: 4, unassigned: 3, team: 9, all: 12, drafts: 1, receivedThisMonth: 7 };

test('chipCountsAppearOnlyWhileTheListIsUnfiltered', () => {
  const counted = chipOptions(SUMMARY, true);
  assert.deepEqual(counted.map((c) => [c.label, c.count]), [
    ['All', 12], ['Needs action', 5], ['Urgent', 2], ['Overdue', 1], ['Query raised', 3],
  ]);
  assert.ok(chipOptions(SUMMARY, false).every((c) => c.count === undefined));
  assert.ok(chipOptions(undefined, true).every((c) => c.count === undefined));
  assert.equal(isUnfiltered({}), true);
  assert.equal(isUnfiltered({ q: 'CL-1' }), false);
  assert.equal(isUnfiltered({ lob: 'HEALTH' }), false);
  assert.equal(isUnfiltered({ chip: 'URGENT', view: 'ALL', page: 2 }), true);
});

test('theMonthLineReadsReceivedSettledAndPaid', () => {
  const money = (v) => `₹${v}`;
  assert.deepEqual(monthItems(SUMMARY, money), [{ value: 7, label: 'received' }]);
  assert.deepEqual(monthItems({ ...SUMMARY, settledThisMonth: 2, paidThisMonth: 500 }, money).map((i) => i.label), ['received', 'settled', 'paid']);
  assert.deepEqual(monthItems({ ...SUMMARY, settledThisMonth: 0, paidThisMonth: 0 }, money).map((i) => i.value), [7, 0, '₹0']);
});

test('urlStateRoundTripsAndKeepsDefaultsOutOfTheUrl', () => {
  const state = { view: 'ALL', chip: 'URGENT', q: 'CL-000123', page: 2, lobGroup: 'MOTOR', lob: 'PRIVATE_CAR', insurerId: 'i-1', handlerId: 'u-1', status: ['SUBMITTED', 'QUERY_RAISED'], eventFrom: '2026-10-01', reportedTo: '2026-11-08' };
  const params = filtersToParams(state, 'MINE');
  const back = parseFilters(new URLSearchParams(params.toString()), 'MINE');
  assert.deepEqual(back, state);
  assert.equal(filtersToParams({ view: 'MINE', page: 0 }, 'MINE').toString(), '');
  assert.equal(parseFilters(new URLSearchParams(''), 'MINE').view, 'MINE');
});

test('badUrlValuesAreIgnored', () => {
  const f = parseFilters(new URLSearchParams('page=-3&view=NOPE&chip=NOPE&status=BOGUS'), 'ALL');
  assert.equal(f.page, 0);
  assert.equal(f.view, 'ALL');
  assert.equal(f.chip, undefined);
  assert.equal(f.status, undefined);
  assert.equal(parseFilters(new URLSearchParams('page=2.9'), 'ALL').page, 2);
  assert.equal(parseFilters(new URLSearchParams('page=abc'), 'ALL').page, 0);
  assert.equal(parseFilters(new URLSearchParams('view=DRAFTS&chip=URGENT'), 'ALL').chip, undefined);
});

test('moreFiltersAreCountedOncePerKindOfFilter', () => {
  assert.equal(filterCount({}), 0);
  assert.equal(filterCount({ lobGroup: 'MOTOR', lob: 'TWO_WHEELER' }), 1);
  assert.equal(filterCount({ eventFrom: '2026-01-01', eventTo: '2026-02-01', status: ['SETTLED'] }), 2);
  assert.equal(filterCount({ insurerId: 'x', handlerId: 'y', reportedFrom: '2026-01-01' }), 3);
});

test('theApiQueryAlwaysNamesTheViewAndDropsChipsOnDrafts', () => {
  const q = listQuery({ view: undefined, chip: 'OVERDUE', page: 3 }, 'MINE');
  assert.equal(q.view, 'MINE');
  assert.equal(q.chip, 'OVERDUE');
  assert.equal(q.page, 3);
  assert.equal(q.size, 25);
  assert.equal(listQuery({ view: 'DRAFTS', chip: 'OVERDUE' }, 'MINE').chip, undefined);
  // The Query raised chip is the open-query list.
  assert.equal(listQuery({ chip: 'QUERY_RAISED' }, 'MINE').openQuery, true);
  assert.equal(listQuery({ chip: 'QUERY_RAISED' }, 'MINE').chip, undefined);
  assert.equal(listQuery({ chip: 'OVERDUE' }, 'MINE').openQuery, undefined);
  assert.ok(!('waitingOn' in listQuery({}, 'MINE')) && !('handling' in listQuery({}, 'MINE')));
});

test('coverLineFallsBackToBenefitNames', () => {
  assert.equal(coverLine({ lobLabel: 'Private car', benefitCode: 'MOTOR_OWN_DAMAGE', route: 'CASHLESS' }), 'Private car · Own damage · Cashless');
  assert.equal(coverLine({ lobLabel: 'Health', benefitCode: 'HOSPITALISATION', benefitLabel: 'Hospital stay' }), 'Health · Hospital stay');
  assert.equal(coverLine({}), '');
});

test('theUpdateSheetOffersEveryStatusExceptQueryRaisedWithLegacyHelp', () => {
  const options = statusOptions('CASHLESS');
  assert.ok(!options.some((o) => o.value === 'QUERY_RAISED'));
  assert.equal(options.find((o) => o.value === 'APPROVED').label, CASHLESS_APPROVED);
  assert.match(LEGACY_STATUS_HINT, /AL issued = Cashless approved/);
  assert.match(LEGACY_STATUS_HINT, /Send to IC = Submitted to insurer/);
  // A claim at Query raised starts the sheet with no status chosen.
  assert.equal(insurerUpdateDefaults({ status: 'QUERY_RAISED' }, {}, '2026-11-12').status, '');
  // At Query raised the status is left for the user to choose; otherwise it starts from the last statement.
  assert.equal(insurerUpdateDefaults({ status: 'SUBMITTED' }, { status: 'QUERY_RAISED' }, '2026-11-12').status, '');
  assert.equal(insurerUpdateDefaults({ status: 'SUBMITTED' }, { status: 'SUBMITTED' }, '2026-11-12').status, 'SUBMITTED');
});

test('theUpdateDefaultsPrefillTheLastStatementAndDateToday', () => {
  const last = { status: 'APPROVED', source: 'TPA', sourceName: 'Safeway', updatedOn: '2026-11-01', insurerClaimNumber: 'IC-9', reference: 'R1', registeredOn: '2026-10-20', claimedAmount: 500, paidAmount: 0, note: 'old' };
  const d = insurerUpdateDefaults(last, {}, '2026-11-12');
  assert.equal(d.updatedOn, '2026-11-12'); assert.equal(d.insurerClaimNumber, 'IC-9'); assert.equal(d.registeredOn, '2026-10-20');
  assert.equal(d.claimedAmount, '500'); assert.equal(d.paidAmount, '0'); assert.equal(d.settledAmount, ''); assert.equal(d.note, '');
});

test('theUpdateBodyLeavesBlanksOutSoUnknownStaysUnknown', () => {
  const v = { ...insurerUpdateDefaults(undefined, { sourceName: ' Example ' }, '2026-11-12'), status: 'SETTLED', claimedAmount: '1000', paidAmount: '0', insurerClaimNumber: ' ', note: ' done ' };
  const b = buildInsurerUpdateBody(v, 4, ['doc-1']);
  assert.equal(b.version, 4); assert.equal(b.sourceName, 'Example'); assert.equal(b.insurerClaimNumber, undefined);
  assert.equal(b.claimedAmount, '1000'); assert.equal(b.paidAmount, '0'); assert.equal(b.approvedAmount, undefined); assert.equal(b.tdsAmount, undefined);
  assert.deepEqual(b.documentIds, ['doc-1']); assert.equal(b.note, 'done');
  assert.equal(buildInsurerUpdateBody(v, 4, []).documentIds, undefined);
  assert.equal(amountProblem(''), true); assert.equal(amountProblem('12.50'), true); assert.notEqual(amountProblem('-1'), true); assert.notEqual(amountProblem('1.234'), true);
});

test('dateProblemsMatchTheServer', () => {
  const ok = { updatedOn: '2026-11-12', registeredOn: '2026-11-01', approvedOn: '2026-11-05', settledOn: '2026-11-10' };
  assert.deepEqual(dateProblems(ok, '2026-11-12'), {});
  assert.ok(dateProblems({ ...ok, settledOn: '2026-11-13' }, '2026-11-12').settledOn);
  assert.ok(dateProblems({ ...ok, approvedOn: '2026-10-30' }, '2026-11-12').approvedOn);
  assert.ok(dateProblems({ ...ok, settledOn: '2026-10-30' }, '2026-11-12').settledOn);
  assert.equal(dateProblems({ ...ok, registeredOn: '' , approvedOn: '2026-01-01' }, '2026-11-12').approvedOn, undefined);
  assert.equal(dateProblems({ ...ok, updatedOn: '2026-11-02' }, '2026-11-12', '2026-11-05').updatedOn, 'Not before 2026-11-05');
  assert.equal(dateProblems(ok, '2026-11-12', '2026-11-12').updatedOn, undefined);
});

test('queriesAreOrderedOpenFirstLongestOpenFirstThenResolvedNewestFirst', () => {
  const q = (id, status, o = {}) => ({ id, status, raisedOn: '2026-11-01', documentsAsked: [], documentsAskedLabels: [], version: 0, ...o });
  const out = orderQueries([q('a', 'RESOLVED', { resolvedOn: '2026-11-03' }), q('b', 'OPEN', { daysOpen: 2 }), q('c', 'RESOLVED', { resolvedOn: '2026-11-09' }), q('d', 'OPEN', { daysOpen: 9 })]);
  assert.deepEqual(out.map((x) => x.id), ['d', 'b', 'c', 'a']);
  assert.equal(askedLine({ documentsAskedLabels: ['Discharge summary', 'Bills'], askedText: 'Cause of illness' }), 'Discharge summary, Bills · Cause of illness');
  assert.equal(askedLine({ documentsAsked: ['RC'], documentsAskedLabels: [] }), 'RC');
  assert.ok(raiseProblem([], '  ')); assert.equal(raiseProblem(['RC'], ''), undefined); assert.equal(raiseProblem([], 'asked'), undefined);
  assert.deepEqual(splitTypes([{ code: 'a', suggested: true }, { code: 'b' }, { code: 'c', suggested: true }]), { suggested: [{ code: 'a', suggested: true }, { code: 'c', suggested: true }], others: [{ code: 'b' }] });
});

test('letterChoicesDropReplacedAndRestrictedDocuments', () => {
  const docs = [{ id: '1', documentId: 'd1' }, { id: '2', documentId: 'd2', supersededBy: '3' }, { id: '4', documentId: 'd4', restricted: true }];
  assert.deepEqual(letterChoices(docs).map((d) => d.documentId), ['d1']);
  assert.deepEqual(letterChoices(undefined), []);
});

test('theTrackShowsTimeSincePreviousStepAndStatusChips', () => {
  assert.equal(sincePrevious('2026-11-10T10:00:00Z'), undefined);
  assert.equal(sincePrevious('2026-11-10T10:00:20Z', '2026-11-10T10:00:00Z'), 'moments later');
  assert.equal(sincePrevious('2026-11-10T10:45:00Z', '2026-11-10T10:00:00Z'), '45 min later');
  assert.equal(sincePrevious('2026-11-10T15:00:00Z', '2026-11-10T10:00:00Z'), '5 h later');
  assert.equal(sincePrevious('2026-11-11T10:00:00Z', '2026-11-10T10:00:00Z'), '1 day later');
  assert.equal(sincePrevious('2026-11-13T10:00:00Z', '2026-11-10T10:00:00Z'), '3 days later');
  assert.equal(sincePrevious('2026-11-09T10:00:00Z', '2026-11-10T10:00:00Z'), undefined);
  const update = { status: 'APPROVED', source: 'INSURER', sourceName: 'Ex', updatedOn: '2026-11-10', note: 'n', recordedAt: 'x', settledAmount: 0 };
  assert.deepEqual(eventChip({ kind: 'INSURER_UPDATE', details: { insurerUpdate: update } }, 'CASHLESS'), { label: CASHLESS_APPROVED, tone: 'success' });
  assert.equal(eventChip({ kind: 'INSURER_UPDATE', details: { insurerUpdate: update } }, 'REIMBURSEMENT').label, 'Approved');
  assert.equal(eventChip({ kind: 'QUERY_RAISED' }).label, 'Query raised');
  assert.equal(eventChip({ kind: 'QUERY_RESOLVED' }).label, 'Query resolved');
  assert.equal(eventChip({ kind: 'ASSIGNED' }), undefined);
  assert.equal(previousStatement({ details: { previousInsurerUpdate: update } }), update);
  const lines = statementLines(update, (d) => d);
  assert.ok(lines.includes('Settled ₹0')); assert.ok(!lines.some((l) => l.startsWith('Claimed')));
});

test('documentsListCurrentOnesFirstAndRestrictedAreRedacted', () => {
  const docs = Array.from({ length: 25 }, (_, i) => ({ id: String(i), supersededBy: i === 0 ? 'x' : undefined }));
  const v = visibleDocuments(docs, false);
  assert.equal(v.shown.length, 20); assert.equal(v.hidden, 5); assert.ok(!v.shown.some((d) => d.supersededBy) || v.shown.at(-1).supersededBy === undefined);
  assert.equal(visibleDocuments(docs, true).hidden, 0);
  assert.equal(documentTitle({ restricted: true, fileName: 'secret.pdf' }), 'Restricted document');
  assert.equal(documentTitle({ restricted: false, documentTypeLabel: 'RC' }), 'RC');
});

test('onlyAManagerSeesGeneralForAProtectedDocument', () => {
  assert.deepEqual(sensitivityChoices('MEDICAL', false, true), ['MEDICAL', 'LEGAL', 'BANK']);
  assert.deepEqual(sensitivityChoices('MEDICAL', true, true), ['GENERAL', 'MEDICAL', 'LEGAL', 'BANK']);
  assert.deepEqual(sensitivityChoices('GENERAL', false, false), ['GENERAL', 'MEDICAL', 'LEGAL', 'BANK']);
  assert.deepEqual(sensitivityChoices('BANK', false, false), ['BANK']);
  assert.deepEqual(sensitivityChoices('BANK', true, false), ['BANK']);
  assert.equal(isLowering('MEDICAL', 'GENERAL'), true);
  assert.equal(isLowering('MEDICAL', 'BANK'), false);
  assert.equal(isLowering('GENERAL', 'GENERAL'), false);
  assert.equal(isLowering('BANK', undefined), false);
});

test('plainDateHasNoTimezoneShift', async () => {
  const { plainDate } = await import('../src/lib/format.ts');
  assert.equal(plainDate('2026-11-08'), '8 Nov 2026');
  assert.equal(plainDate('2026-01-01'), '1 Jan 2026');
  assert.equal(plainDate(undefined), '—');
});

/* ---- WP-B2: outcome details, hearing, suggestions, supplementary ---- */
import { buildOutcome, hearingDate, hearingLabel, outcomeGroups, outcomeErrorField } from '../src/features/claims/insurerModel.ts';
import { cancelDefaults, lifeStatusDefaults } from '../src/features/servicing/prefill.ts';
import { supplementFromParams, supplementaryReason, supplementaryRoute } from '../src/features/claims/intakeModel.ts';
import { LIFE_STATUS } from '../src/features/servicing/types.ts';

const OUTCOME_FORM = {
  lob: 'MOTOR', version: 'v', sections: [{ code: 'SETTLEMENT', label: 'Settlement', ownerScope: 'CLAIM', repeatable: false, fields: [
    { key: 'settlement_basis', label: 'Settlement basis', valueType: 'REFERENCE', options: { source: 'INLINE', inline: [{ value: 'TOTAL_LOSS', label: 'Total loss' }] } },
    { key: 'idv_paid', label: 'IDV paid', valueType: 'DECIMAL', uiConfig: { format: 'money' } },
    { key: 'next_hearing_on', label: 'Next hearing', valueType: 'DATE' },
    { key: 'vehicle_recovered', label: 'Vehicle recovered', valueType: 'BOOLEAN' },
  ] }],
};
const FMT = (iso) => `d:${iso}`;
const UPDATE = { status: 'SETTLED', source: 'INSURER', sourceName: 'Acme', updatedOn: '2026-11-01', recordedAt: 't', note: 'n' };

test('outcomeIsSentWithoutBlanksAndReferencesKeepTheirId', () => {
  const payload = { SETTLEMENT: { values: { settlement_basis: { id: 'TOTAL_LOSS' }, idv_paid: '500000', next_hearing_on: null, vehicle_recovered: false } }, EMPTY: { values: { a: null, b: '' } } };
  assert.deepEqual(buildOutcome(payload), { SETTLEMENT: { values: { settlement_basis: { id: 'TOTAL_LOSS' }, idv_paid: '500000', vehicle_recovered: false } } });
  assert.equal(buildOutcome({ EMPTY: { values: { a: null } } }), undefined);
  // Replaced whole: emptying the form after an earlier outcome clears it.
  assert.deepEqual(buildOutcome({ EMPTY: { values: { a: null } } }, true), {});
  const body = buildInsurerUpdateBody({ ...insurerUpdateDefaults(undefined, { status: 'SETTLED', sourceName: 'Acme' }, '2026-11-02'), note: 'x' }, 3, [], { outcome: buildOutcome(payload), setNextActionFromHearing: true });
  assert.deepEqual(body.outcome.SETTLEMENT.values.settlement_basis, { id: 'TOTAL_LOSS' });
  assert.equal(body.setNextActionFromHearing, true);
  const plain = buildInsurerUpdateBody({ ...insurerUpdateDefaults(undefined, { status: 'SETTLED', sourceName: 'Acme' }, '2026-11-02'), note: 'x' }, 3, []);
  assert.equal('outcome' in plain, false); assert.equal('setNextActionFromHearing' in plain, false);
});

test('theHearingCheckboxAppearsOnlyWithAHearingDate', () => {
  assert.equal(hearingDate({ SETTLEMENT: { values: { next_hearing_on: '' } } }), undefined);
  assert.equal(hearingDate({ SETTLEMENT: { values: { idv_paid: '1' } } }), undefined);
  assert.equal(hearingDate(undefined), undefined);
  assert.equal(hearingDate({ OTHER: { values: { next_hearing_on: '2026-12-01' } } }), '2026-12-01');
  assert.equal(hearingLabel('2026-12-01', FMT), 'Set next action: Hearing on d:2026-12-01');
  assert.equal(outcomeErrorField('outcome.SETTLEMENT.next_hearing_on'), 'SETTLEMENT.next_hearing_on');
  assert.equal(outcomeErrorField('note'), undefined);
});

test('theOutcomeIsPrefilledFromThePreviousStatementAndShownByTypeUnderItsSectionLabel', () => {
  const outcome = { SETTLEMENT: { values: { settlement_basis: { id: 'TOTAL_LOSS' }, idv_paid: '500000', next_hearing_on: '2026-12-01', vehicle_recovered: true } } };
  const groups = outcomeGroups(OUTCOME_FORM, outcome, FMT);
  assert.deepEqual(groups, [{ code: 'SETTLEMENT', label: 'Settlement', rows: [['Settlement basis', 'Total loss'], ['IDV paid', '₹5,00,000'], ['Next hearing', 'd:2026-12-01'], ['Vehicle recovered', 'Yes']] }]);
  // Without the form the keys are humanised; unreported values never show.
  assert.deepEqual(outcomeGroups(undefined, { X_Y: { values: { some_key: 'v', blank: null } } }, FMT), [{ code: 'X_Y', label: 'X y', rows: [['Some key', 'v']] }]);
  assert.deepEqual(outcomeGroups(OUTCOME_FORM, undefined, FMT), []);
  const lines = statementLines({ ...UPDATE, outcome }, FMT, OUTCOME_FORM);
  assert.ok(lines.includes('Settlement basis: Total loss'));
  assert.equal(statementLines(UPDATE, FMT, OUTCOME_FORM).some((l) => l.includes('Settlement')), false);
});

test('suggestedPolicyActionsFillTheExistingSheets', () => {
  assert.deepEqual(cancelDefaults({ kind: 'CANCELLATION', reasonCode: 'TOTAL_LOSS', requestedEffectiveOn: '2026-11-01', note: 'Total loss settled' }),
    { reasonCode: 'TOTAL_LOSS', requestedEffectiveOn: '2026-11-01', note: 'Total loss settled' });
  assert.deepEqual(cancelDefaults(undefined), { reasonCode: '', requestedEffectiveOn: '', note: '' });
  assert.deepEqual(lifeStatusDefaults({ expectedCurrent: 'IN_FORCE', status: 'TERMINATED_ON_DEATH', effectiveOn: '2026-10-30', note: 'Death claim settled' }, '2026-11-12'),
    { status: 'TERMINATED_ON_DEATH', effectiveOn: '2026-10-30', insurerReference: '', note: 'Death claim settled' });
  assert.equal(lifeStatusDefaults({ status: 'PREMIUM_WAIVED' }, '2026-11-12').effectiveOn, '2026-11-12');
  assert.equal(LIFE_STATUS.TERMINATED_ON_DEATH, 'Terminated on death');
  assert.equal(LIFE_STATUS.PREMIUM_WAIVED, 'Premiums waived');
});

test('aSupplementaryClaimStartsFromTheSamePolicyInsuredAndBenefit', () => {
  const route = supplementaryRoute({ id: 'c1', reference: 'CLM-9', policyId: 'p1', insuredItemId: 'i1', benefitCode: 'HOSPITALISATION' });
  assert.ok(route.startsWith('/claims/new?'));
  const got = supplementFromParams(new URL(`http://x${route}`).searchParams);
  assert.deepEqual(got, { insuredItemId: 'i1', benefitCode: 'HOSPITALISATION', of: { id: 'c1', reference: 'CLM-9' } });
  assert.equal(new URL(`http://x${route}`).searchParams.get('policyId'), 'p1');
  assert.equal(supplementFromParams(new URLSearchParams('policyId=p1')).of, undefined);
  assert.equal(supplementaryReason('CLM-9'), 'Supplementary to CLM-9');
});

import { claimCurrency, claimNamesItem, subjectLabel } from '../src/features/claims/labels.ts';
import { foreignAmount } from '../src/features/claims/insurerModel.ts';

test('aClaimSubjectIsNamedForItsLob', () => {
  assert.equal(subjectLabel('TRAVEL', 'picker', 'TRAVEL'), 'Traveller');
  assert.equal(subjectLabel('PROPERTY', 'picker', 'JEWELLERS_BLOCK'), 'Premises');
  assert.equal(subjectLabel('PROPERTY', 'picker', 'PROPERTY'), 'Location');
  assert.equal(subjectLabel('MARINE', 'fact', 'MARINE_CARGO'), 'Consignment');
  assert.equal(subjectLabel('EMPLOYEE_BENEFITS', 'fact', 'WORKMEN_COMPENSATION'), 'Worker');
  assert.equal(subjectLabel('EMPLOYEE_BENEFITS', 'fact', 'GROUP_HEALTH'), 'Patient');
  assert.equal(subjectLabel('HEALTH', 'picker'), 'Insured person');
  // Whether a claim names an item is the server's rule per benefit: the chosen benefit's, else any benefit's.
  const transit = { code: 'JB_TRANSIT_LOSS', namesItem: false };
  const burglary = { code: 'JB_BURGLARY_ROBBERY', namesItem: true };
  assert.equal(claimNamesItem(transit, [burglary, transit]), false);
  assert.equal(claimNamesItem(burglary, [burglary, transit]), true);
  assert.equal(claimNamesItem(undefined, [burglary, transit]), true);
  assert.equal(claimNamesItem(undefined, [{ code: 'MARINE_CARGO_LOSS', namesItem: false }]), false);
  assert.equal(claimNamesItem(undefined, undefined), true);
});

test('aTravelClaimsForeignAmountsShowInItsCurrencyAndRupeesStayRupees', () => {
  const details = { CLAIM_TRAVEL_INCIDENT: { values: { claim_currency: { id: 'USD', text: 'US dollar (USD)' }, claimed_foreign_amount: '2500' } } };
  assert.equal(claimCurrency(details), 'USD');
  assert.equal(claimCurrency({ CLAIM_TRAVEL_INCIDENT: { values: {} } }), undefined);
  assert.equal(claimCurrency(null), undefined);
  // A personal accident claim records no currency: the policy's sum insured currency is used.
  assert.equal(claimCurrency({}, { coverages: [{ code: 'TRAVEL_MEDICAL' }, { code: 'TRAVEL_PERSONAL_ACCIDENT', currency: 'EUR' }] }), 'EUR');
  assert.equal(claimCurrency(details, { coverages: [{ code: 'X', currency: 'EUR' }] }), 'USD');
  assert.equal(claimCurrency({}, { coverages: [{ code: 'BASE_SUM_INSURED' }] }), undefined);
  assert.equal(foreignAmount(1250.5, 'USD'), 'USD 1,250.5');
  assert.equal(foreignAmount(1250, 'OTHER'), '1,250 (claim currency)');
  assert.equal(foreignAmount(1250), '1,250 (claim currency)');
  const form = {
    lob: 'TRAVEL', stage: 'CLAIM', version: 'v', sections: [{
      code: 'CLAIM_OUT_TRAVEL', label: 'Settlement abroad', fields: [
        { key: 'settled_foreign_amount', label: 'Settled (claim currency)', valueType: 'DECIMAL', uiConfig: { format: 'foreign' } },
        { key: 'settlement_exchange_rate', label: 'Exchange rate (₹ per unit)', valueType: 'DECIMAL' },
      ],
    }, {
      code: 'CLAIM_OUT_PROPERTY', label: 'Assessment', fields: [
        { key: 'assessed_loss_amount', label: 'Assessed loss (₹)', valueType: 'DECIMAL', uiConfig: { format: 'money' } },
      ],
    }],
  };
  const outcome = { CLAIM_OUT_TRAVEL: { values: { settled_foreign_amount: '2000', settlement_exchange_rate: '83.25' } }, CLAIM_OUT_PROPERTY: { values: { assessed_loss_amount: '166500' } } };
  assert.deepEqual(outcomeGroups(form, outcome, FMT, 'USD').map((g) => g.rows), [
    [['Settled (claim currency)', 'USD 2,000'], ['Exchange rate (₹ per unit)', '83.25']],
    [['Assessed loss (₹)', '₹1,66,500']],
  ]);
  assert.deepEqual(outcomeGroups(form, outcome, FMT)[0].rows[0], ['Settled (claim currency)', '2,000 (claim currency)']);
  assert.ok(statementLines({ ...UPDATE, outcome }, FMT, form, 'EUR').includes('Settled (claim currency): EUR 2,000'));
});

import { coverageFor } from '../src/features/claims/intakeModel.ts';

test('aClaimOnAnItemIsCheckedAgainstThePolicysCoversAndThatItemsOwn', () => {
  const policy = { coverageCodes: ['JB_TRANSIT_ANGADIA', 'JB_STOCK_IN_SAFE', 'JB_CASH'], policyCoverageCodes: ['JB_TRANSIT_ANGADIA'],
    itemCoverageCodes: { shop: ['JB_STOCK_IN_SAFE'], workshop: ['JB_CASH'] } };
  assert.deepEqual(coverageFor(policy), ['JB_TRANSIT_ANGADIA', 'JB_STOCK_IN_SAFE', 'JB_CASH']);
  assert.deepEqual(coverageFor(policy, 'shop'), ['JB_TRANSIT_ANGADIA', 'JB_STOCK_IN_SAFE']);
  assert.deepEqual(coverageFor(policy, 'other'), ['JB_TRANSIT_ANGADIA']);
});

import { acceptFor, DEFAULT_ACCEPT } from '../src/features/claims/documentModel.ts';

test('theFilePickerAcceptsWhatTheKindOfDocumentAccepts', () => {
  const types = [{ code: 'STOCK_REGISTER', acceptedMime: ['application/pdf', 'text/csv'] }, { code: 'CLAIM_FORM' }];
  assert.equal(acceptFor(types, 'STOCK_REGISTER'), 'application/pdf,text/csv');
  assert.equal(acceptFor(types, 'CLAIM_FORM'), DEFAULT_ACCEPT);
  assert.equal(acceptFor(undefined, 'STOCK_REGISTER'), DEFAULT_ACCEPT);
  assert.equal(acceptFor(types, undefined), DEFAULT_ACCEPT);
});
