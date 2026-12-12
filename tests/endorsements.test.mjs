import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import {
  autoGross, cardOrder, rowLock, lockOnItem, owningCard, splitDecisionErrors, cardProblem, conflictOf, documentProblems, endorseHref, fieldLock, itemLock, newRef, ownerOf, proposerInput, REF_PATTERN, sectionProblems, transferLock, versionAfter, decideRequest, decisionBody, decisionFields, decisionProblems, detailsProblems, documentProblem, filtersToParams,
  grossMatches, idempotencyFor, lateTransfer, listQuery, parseFilters, statusTabs, STATUS_CHIPS, STATUS_TABS, premiumCard, premiumProblems, emptyPremium, DOCUMENT_TOO_BIG,
  firstOpenStep, stepFromParam, reasonSections,
} from '../src/features/endorsements/model.ts';

test('queue filters round-trip through the URL and short searches are not sent', () => {
  const f = parseFilters(new URLSearchParams('tab=mine&status=WITH_INSURER&lob=HEALTH&aged=true&q=ab'), 'all');
  assert.deepEqual(f, { tab: 'mine', status: 'WITH_INSURER', lob: 'HEALTH', aged: true, q: 'ab' });
  assert.equal(listQuery(f).q, undefined);
  assert.equal(listQuery({ ...f, q: ' abc ' }).q, 'abc');
  assert.equal(listQuery(f).assignee, 'me');
  assert.equal(listQuery({ ...f, tab: 'all' }).assignee, undefined);
  assert.equal(filtersToParams(parseFilters(new URLSearchParams(''), 'all'), 'all').toString(), '');
  assert.equal(parseFilters(new URLSearchParams('status='), 'all').status, undefined);
  assert.equal(parseFilters(new URLSearchParams(''), 'mine').tab, 'mine');
});

test('the list shows the five status tabs; a status without a tab still shows as a chip', () => {
  assert.deepEqual(STATUS_TABS.map((t) => t.label), ['All', 'In progress', 'Approved', 'Rejected', 'Withdrawn']);
  assert.deepEqual(STATUS_TABS.map((t) => t.value), [undefined, 'OPEN', 'APPROVED', 'REJECTED', 'WITHDRAWN']);
  for (const s of [undefined, 'OPEN', 'APPROVED']) assert.equal(statusTabs(s), STATUS_TABS);
  for (const [s, label] of [['DRAFT', 'Draft'], ['WITH_INSURER', 'With insurer'], ['CLOSED', 'Closed']]) {
    const chips = statusTabs(s);
    assert.equal(chips.length, 6);
    assert.deepEqual(chips[5], { value: s, label });
  }
  // More filters keeps the two open statuses apart.
  assert.deepEqual(STATUS_CHIPS.map((c) => c.value), [undefined, 'OPEN', 'DRAFT', 'WITH_INSURER', 'APPROVED', 'REJECTED', 'WITHDRAWN']);
});

test('details card messages', () => {
  assert.deepEqual(detailsProblems({ reasonIds: [], otherSelected: false, otherText: '', premiumChange: '' }), {
    reasonIds: 'Please select at least one reason.',
    premiumChange: 'Please select whether the customer pays extra or gets a refund.',
  });
  assert.equal(detailsProblems({ reasonIds: [], otherSelected: true, otherText: ' ', premiumChange: 'NONE' }).otherText, 'Please type the reason.');
  assert.equal(detailsProblems({ reasonIds: [], otherSelected: true, otherText: 'x'.repeat(101), premiumChange: 'NONE' }).otherText, 'The reason is at most 100 characters.');
});

test('a refused card save is read into field messages, a footer summary and flags', () => {
  const p = cardProblem({ status: 422, code: 'INVALID_ENDORSEMENT', message: 'bad', errors: [
    { field: 'netPremium', message: "Please enter the premium from the insurer's letter." }, { field: 'paymentNow.paidOn', message: 'Enter the date the customer paid.' }] });
  assert.equal(p.fields.netPremium, "Please enter the premium from the insurer's letter.");
  assert.equal(p.summary, '2 fields need fixing.');
  assert.equal(p.stale, false);
  assert.equal(cardProblem({ status: 409, code: 'CONCURRENT_MODIFICATION', message: 'x', errors: [] }).stale, true);
  assert.match(cardProblem({ status: 409, code: 'ENDORSEMENT_LOCKED', message: 'x', errors: [] }).summary, /closed/);
  const owner = cardProblem({ status: 409, code: 'OWNER_ALREADY_A_CUSTOMER', message: 'm', errors: [], body: { matches: [{ partyId: 'p1', name: 'Asha', matchedOn: ['PAN'] }] } });
  assert.equal(owner.matches?.[0].partyId, 'p1');
});

test('premium gross follows net plus tax in paise and may differ by one rupee', () => {
  assert.equal(autoGross('1000', '180'), '1180.00');
  assert.equal(autoGross('0.1', '0.2'), '0.30');
  assert.equal(autoGross('', '10'), undefined);
  assert.equal(autoGross('1000', ''), '1000.00');
  assert.equal(grossMatches('1000', '180', '1181'), true);
  assert.equal(grossMatches('1000', '180', '1181.50'), false);
});

test('premium messages and the PREMIUM card body', () => {
  const v = { ...emptyPremium(), net: '-1', tax: '', gross: '' };
  assert.equal(premiumProblems(v, { change: 'EXTRA', life: false, instrument: false }).netPremium, 'Amount cannot be negative.');
  assert.equal(premiumProblems({ ...emptyPremium() }, { change: 'EXTRA', life: false, instrument: false }).netPremium, "Please enter the premium from the insurer's letter.");
  assert.equal(premiumProblems({ ...emptyPremium(), net: '0', gross: '0' }, { change: 'REFUND', life: false, instrument: false }).grossPremium, 'Premium must be more than zero.');
  assert.deepEqual(premiumProblems({ ...emptyPremium() }, { change: 'NONE', life: false, instrument: false }), {});
  const paid = { ...emptyPremium(), net: '1000', tax: '180', gross: '1180', paid: true };
  const errs = premiumProblems(paid, { change: 'EXTRA', life: false, instrument: true });
  assert.ok(errs['paymentNow.paymentModeCode'] && errs['paymentNow.chequeNumber'] && errs['paymentNow.bankName']);
  const life = { ...emptyPremium(), net: '500', tax: '90', gross: '590', application: 'NEW_INSTALMENT', instalment: '600', instalmentFrom: '2027-01-01' };
  assert.deepEqual(premiumCard(3, life, 'EXTRA', true), {
    version: 3, card: 'PREMIUM', netPremium: 500, taxAmount: 90, grossPremium: 590, premiumApplication: 'NEW_INSTALMENT',
    newInstalmentAmount: 600, newInstalmentFrom: '2027-01-01', paymentNow: { paid: false },
  });
  assert.equal(premiumCard(3, life, 'REFUND', true).paymentNow, undefined);
});

test('files over 5 MB or of another type are refused with the plan wording', () => {
  assert.equal(documentProblem({ name: 'a.pdf', type: 'application/pdf', size: 5 * 1024 * 1024 + 1 }), DOCUMENT_TOO_BIG);
  assert.equal(DOCUMENT_TOO_BIG, 'That file is larger than 5 MB.');
  assert.equal(documentProblem({ name: 'a.pdf', type: 'application/pdf', size: 1000 }), undefined);
  assert.ok(documentProblem({ name: 'a.docx', type: 'application/msword', size: 10 }));
});

test('RC transfer older than 14 days warns', () => {
  assert.equal(lateTransfer('2026-11-01', '2026-11-18'), true);
  assert.equal(lateTransfer('2026-11-04', '2026-11-18'), false);
});

test('decision carries both versions and one Idempotency-Key per distinct body', () => {
  const e = { version: 4, policy: { version: 9, coverStartsOn: '2026-01-01', coverEndsOn: '2026-12-31' }, documents: {} };
  const body = decisionBody(e, { decision: 'APPROVED', endorsementNumber: ' E-1 ', effectiveOn: '2026-06-01', issuedOn: '2026-06-02', letterDocumentId: 'doc' });
  assert.deepEqual(body, { decision: 'APPROVED', version: 4, policyVersion: 9, endorsementNumber: 'E-1', effectiveOn: '2026-06-01', issuedOn: '2026-06-02', letterDocumentId: 'doc' });
  assert.deepEqual(decisionBody(e, { decision: 'REJECTED', rejectionReason: ' no ' }), { decision: 'REJECTED', version: 4, policyVersion: 9, rejectionReason: 'no' });
  let n = 0;
  const first = idempotencyFor(undefined, body, () => `k${++n}`);
  assert.equal(idempotencyFor(first, { ...body }, () => `k${++n}`).key, 'k1');
  assert.equal(idempotencyFor(first, { ...body, version: 5 }, () => `k${++n}`).key, 'k2');
  const req = decideRequest('e1', body, first.key);
  assert.equal(req.path, '/endorsements/e1/decide');
  assert.equal(req.init.method, 'POST');
  assert.equal(req.init.headers['Idempotency-Key'], 'k1');
  assert.equal(req.init.body.policyVersion, 9);
});

test('status card checks before approving', () => {
  const e = { policy: { coverStartsOn: '2026-01-01', coverEndsOn: '2026-12-31' }, documents: {} };
  const found = decisionProblems({ decision: 'APPROVED', endorsementNumber: '', effectiveOn: '2027-01-01', issuedOn: '' }, e);
  assert.match(found.endorsementNumber, /endorsement number/);
  assert.match(found.effectiveOn, /must be between/);
  assert.ok(found.issuedOn);
  assert.equal(found.letter, 'Please upload the endorsement letter.');
  assert.equal(decisionProblems({ decision: 'REJECTED', rejectionReason: '' }, e).rejectionReason, 'Please enter the reason given by the insurer.');
  const taken = decisionFields(cardProblem({ status: 409, code: 'ENDORSEMENT_NUMBER_TAKEN', message: 'This endorsement number is already saved on another endorsement of Acme.', errors: [] }));
  assert.match(taken.endorsementNumber, /already saved on another endorsement of Acme/);
});

/** sectionDiff pulls in other modules (no file extensions), so it is bundled the way vite does. */
async function load(entry) {
  const out = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
}
const { overlayLines, sectionBody, takenRefs, newDraftItem, savedPanEcho } = await load('src/features/endorsements/sectionDiff.ts');

const text = (key, extra = {}) => ({ key, label: key, valueType: 'TEXT', editable: true, requiredOn: [], ...extra });
const pan = text('pan', { validation: { kind: 'PAN' } });
const section = { code: 'PROPOSER', label: 'Proposer', repeatable: false, fields: [pan, text('name')] };
const members = { code: 'INSURED_MEMBER', label: 'Members', repeatable: true, fields: [pan, text('first')] };
const def = { sections: [section, members] };

test('a saved sealed PAN shows masked and is sent back as that echo only while unchanged; retyping sends the new PAN', () => {
  const original = { PROPOSER: { values: { pan: 'XXXXX1111X', name: 'Asha' } } };
  const lines = [{ id: 'l1', action: 'CHANGE_FIELD', sectionCode: 'PROPOSER', fieldKey: 'pan', newValue: 'XXXXX9999X', changedSinceDraft: false, notEndorsableAnyMore: false }];
  const { values } = overlayLines(def, original, lines);
  assert.equal(values.PROPOSER.values.pan, 'XXXXX9999X');
  assert.deepEqual(original.PROPOSER.values.pan, 'XXXXX1111X');
  // Untouched: the echo keeps the saved line (the server replaces a card's lines), and the policy's own value is not a change.
  assert.deepEqual(sectionBody(section, values.PROPOSER, original.PROPOSER, new Set()).values, { pan: 'XXXXX9999X' });
  assert.deepEqual(sectionBody(section, original.PROPOSER, original.PROPOSER, new Set()).values, {});
  const typed = { values: { ...values.PROPOSER.values, pan: 'ABCDE1234F' } };
  assert.deepEqual(sectionBody(section, typed, original.PROPOSER, new Set()).values, { pan: 'ABCDE1234F' });
});

test('overlay: removals, added items and locks shape the member card body', () => {
  const original = { INSURED_MEMBER: { values: {}, items: [{ id: 'a', values: { pan: 'XXXXX1111X', first: 'A' } }, { id: 'b', values: { pan: '', first: 'B' } }] } };
  const lines = [
    { id: 'l1', action: 'REMOVE_ITEM', sectionCode: 'INSURED_MEMBER', insuredItemId: 'a' },
    { id: 'l2', action: 'ADD_ITEM', sectionCode: 'INSURED_MEMBER', itemRef: 'r1', newValue: { first: 'C', pan: 'XXXXX2222X' } },
  ];
  const { values, removed } = overlayLines(def, original, lines);
  assert.deepEqual(removed.INSURED_MEMBER, ['a']);
  const body = sectionBody(members, values.INSURED_MEMBER, original.INSURED_MEMBER, new Set(removed.INSURED_MEMBER));
  assert.deepEqual(body.remove, ['a']);
  assert.deepEqual(body.add, [{ ref: 'r1', values: { pan: 'XXXXX2222X', first: 'C' } }]);
  // Another endorsement is removing b: nothing is sent for it; a field lock only skips that field.
  const edited = { items: [original.INSURED_MEMBER.items[0], { id: 'b', values: { pan: '', first: 'Bee' } }] };
  const locks = [{ action: 'REMOVE_ITEM', sectionCode: 'INSURED_MEMBER', insuredItemId: 'b' }];
  assert.deepEqual(sectionBody(members, edited, original.INSURED_MEMBER, new Set(), locks).items, []);
  const fieldLocked = [{ action: 'CHANGE_FIELD', sectionCode: 'INSURED_MEMBER', fieldKey: 'first', insuredItemId: 'b' }];
  assert.deepEqual(sectionBody(members, edited, original.INSURED_MEMBER, new Set(), fieldLocked).items, []);
  assert.deepEqual(sectionBody(members, edited, original.INSURED_MEMBER, new Set()).items, [{ id: 'b', values: { first: 'Bee' } }]);
});

test('refs of added items: short, valid, unique across sections and saved lines', () => {
  const taken = takenRefs({ INSURED_MEMBER: { values: {}, items: [{ id: 'new:aaa', values: {} }, { id: 'x', values: {} }] } }, [{ itemRef: 'bbb' }, {}]);
  assert.deepEqual(taken.sort(), ['aaa', 'bbb']);
  const item = newDraftItem(members, taken);
  const ref = item.id.slice('new:'.length);
  assert.match(ref, REF_PATTERN);
  assert.ok(ref.length <= 12);
  let n = 0;
  const same = () => (n++ < 20 ? 0 : 0.5);
  assert.notEqual(newRef(['raaaaaaaa'], same), 'raaaaaaaa');
  assert.match(newRef(), REF_PATTERN);
});

test('error paths: stored items by id, added by ref, whole section bare, exact code match', () => {
  const items = [{ id: 'u1' }, { id: 'new:abc' }];
  const fields = {
    'INSURED_MEMBER[u1].member_dob': 'dob',
    'INSURED_MEMBER[ref:abc].first': 'first',
    'INSURED_MEMBER[u1]': 'This nominee goes with the member being removed.',
    INSURED_MEMBER: 'At least one person must stay covered.',
    'INSURED_MEMBER[gone].x': 'ghost',
    'INSURED_MEMBER_EXTRA.key': 'other section',
    'INSURED_MEMBER_EXTRA[u1].key': 'other section',
    'VEHICLE.engine': 'vehicle',
    'paymentNow.paidOn': 'not a section',
  };
  const p = sectionProblems(fields, 'INSURED_MEMBER', items);
  assert.deepEqual(p.fields, { 'INSURED_MEMBER.items.0.values.member_dob': 'dob', 'INSURED_MEMBER.items.1.values.first': 'first' });
  assert.deepEqual(p.items, { u1: ['This nominee goes with the member being removed.'] });
  assert.deepEqual(p.section.sort(), ['At least one person must stay covered.', 'ghost']);
  assert.deepEqual(sectionProblems(fields, 'VEHICLE', []).fields, { 'VEHICLE.values.engine': 'vehicle' });
  assert.deepEqual(sectionProblems(fields, 'INSURED', items), { fields: {}, section: [], items: {} });
});

test('DOCUMENT_REQUIRED entries land on the letter or the matching slot', () => {
  const slots = [{ name: 'Death certificate', reasonDocumentIds: ['D-1', 'd-2'] }, { name: 'Form 60 / PAN', reasonDocumentIds: [] }];
  const r = documentProblems({
    letterDocumentId: 'Please upload the endorsement letter.',
    'documents.d-2': 'Please upload the Death certificate.',
    'documents.form-60-pan': 'Please upload the Form 60 / PAN.',
    'documents.unknown': 'Please upload the Mystery.',
  }, slots);
  assert.equal(r.letter, 'Please upload the endorsement letter.');
  assert.deepEqual(r.slots, { 'Death certificate': 'Please upload the Death certificate.', 'Form 60 / PAN': 'Please upload the Form 60 / PAN.' });
  assert.deepEqual(r.other, ['Please upload the Mystery.']);
  // A missing slot document no longer pins the error on the letter.
  const f = decisionFields(cardProblem({ status: 422, code: 'DOCUMENT_REQUIRED', message: 'Please upload the Death certificate.', errors: [{ field: 'documents.d-1', message: 'Please upload the Death certificate.' }] }), slots);
  assert.equal(f.letter, undefined);
  assert.equal(f.documents, 'Please upload the Death certificate.');
  const taken = decisionFields(cardProblem({ status: 409, code: 'ENDORSEMENT_NUMBER_TAKEN', message: 'This endorsement number is already saved on another endorsement of Acme Insurance.', errors: [] }));
  assert.match(taken.endorsementNumber, /Acme Insurance/);
});

test('locks: field on the field and item, item removal on the whole item, proposer on the transfer', () => {
  const locks = [
    { action: 'CHANGE_FIELD', sectionCode: 'VEHICLE', fieldKey: 'rto', insuredItemId: 'v1', reason: 'RC change' },
    { action: 'CHANGE_FIELD', sectionCode: 'NOMINEE', fieldKey: 'share', nomineeId: 'n1', reason: 'x' },
    { action: 'REMOVE_ITEM', sectionCode: 'INSURED_MEMBER', insuredItemId: 'm1', reason: 'Member left' },
    { action: 'CHANGE_PROPOSER', reason: 'Sold' },
  ];
  assert.equal(fieldLock(locks, 'VEHICLE', 'rto')?.reason, 'RC change');
  assert.equal(fieldLock(locks, 'VEHICLE', 'other'), undefined);
  assert.equal(fieldLock(locks, 'NOMINEE', 'share', 'n1')?.nomineeId, 'n1');
  assert.equal(fieldLock(locks, 'NOMINEE', 'share', 'n2'), undefined);
  assert.equal(fieldLock(locks, 'INSURED_MEMBER', 'any', 'm1')?.action, 'REMOVE_ITEM');
  assert.equal(itemLock(locks, 'INSURED_MEMBER', 'm1')?.reason, 'Member left');
  assert.equal(itemLock(locks, 'INSURED_MEMBER', 'm2'), undefined);
  assert.equal(transferLock(locks)?.reason, 'Sold');
  assert.equal(transferLock(locks.slice(0, 3)), undefined);
});

test('a stale version carries the fresh endorsement, which re-seeds the screen', () => {
  const body = { currentVersion: 7, currentPolicyVersion: 3, endorsement: { id: 'e1', version: 7 } };
  const c = conflictOf({ code: 'CONCURRENT_MODIFICATION', body });
  assert.equal(c.endorsement.version, 7);
  assert.equal(c.currentPolicyVersion, 3);
  assert.equal(conflictOf({ code: 'ENDORSEMENT_LOCKED', body }), undefined);
  assert.equal(versionAfter({ code: 'CONCURRENT_MODIFICATION', body: { currentVersion: 9 } }, 2), 9);
  assert.equal(versionAfter({ code: 'CONCURRENT_MODIFICATION', body: {} }, 2), 2);
  const p = cardProblem({ status: 409, code: 'CONCURRENT_MODIFICATION', message: 'x', errors: [], body });
  assert.equal(p.stale, true);
  assert.equal(p.conflict.endorsement.id, 'e1');
  assert.match(p.summary, /Someone else changed this endorsement; it has been reloaded/);
});

test('Save & Proceed saves in the declared order', () => {
  const ids = ['documents', 'section-B', 'premium', 'transfer', 'section-A', 'details'];
  assert.deepEqual(cardOrder(ids, ['A', 'B']), ['details', 'section-A', 'section-B', 'transfer', 'premium', 'documents']);
});

test('the transfer card is rebuilt from the saved transfer and is not dirty until edited', () => {
  assert.equal(ownerOf({ mode: 'NONE' }).mode, 'none');
  const e = ownerOf({ mode: 'EXISTING', newProposerPartyId: 'p1', newProposerName: 'Asha', rcTransferOn: '2026-11-01' });
  assert.deepEqual([e.mode, e.party, e.rcTransferOn], ['existing', { id: 'p1', name: 'Asha' }, '2026-11-01']);
  const saved = { mode: 'NEW', rcTransferOn: '2026-11-01', newProposer: { type: 'ORGANISATION', legalName: 'Acme', mobile: '9876543210', pan: 'XXXXX1234X' } };
  const n = ownerOf(saved);
  assert.equal(n.mode, 'new');
  assert.equal(JSON.stringify(n), JSON.stringify(ownerOf(saved)));
  assert.deepEqual(proposerInput(n.person), { type: 'ORGANISATION', legalName: 'Acme', mobile: '9876543210', email: undefined, pan: 'XXXXX1234X' });
});

test('a list row Endorse keeps the list search and filters', () => {
  assert.equal(endorseHref('p1', '?q=abc&lob=HEALTH'), '/policies/p1?q=abc&lob=HEALTH&do=endorse');
  assert.equal(endorseHref('p1', ''), '/policies/p1?do=endorse');
});

test('client PAN validation is untouched: a masked PAN already fits the letter pattern, a short one does not', async () => {
  const { fieldProblem } = await load('src/features/forms/validation.ts');
  const f = { key: 'pan', label: 'PAN', valueType: 'TEXT', editable: true, requiredOn: [], validation: { kind: 'PAN' } };
  assert.equal(fieldProblem(f, 'XXXXX1234X', 'SAVE', true), undefined);
  assert.ok(fieldProblem(f, 'ABCDE12', 'SAVE', true));
});

test('a new item takes no lock of another member; any lock on a stored item blocks its removal', () => {
  const locks = [{ action: 'CHANGE_FIELD', sectionCode: 'INSURED_MEMBER', fieldKey: 'first', insuredItemId: 'm1', reason: 'r' }];
  const row = { repeatable: true };
  assert.equal(rowLock(locks, 'INSURED_MEMBER', 'first', { ...row, itemId: 'm1' })?.reason, 'r');
  assert.equal(rowLock(locks, 'INSURED_MEMBER', 'first', { ...row, itemId: undefined, isNew: true }), undefined);
  assert.equal(rowLock(locks, 'INSURED_MEMBER', 'first', { ...row, itemId: 'm2' }), undefined);
  assert.equal(lockOnItem(locks, 'm1')?.reason, 'r');
  assert.equal(lockOnItem(locks, 'm2'), undefined);
});

test('a PAN typo fixed in the letters keeps the same mask: the saved line is still sent and shown as changed', () => {
  const panField = text('pan', { validation: { kind: 'PAN' } });
  const sec = { code: 'PROPOSER', label: 'P', repeatable: false, fields: [panField] };
  const original = { PROPOSER: { values: { pan: 'XXXXX1234X' } } };
  const lines = [{ id: 'l', action: 'CHANGE_FIELD', sectionCode: 'PROPOSER', fieldKey: 'pan', newValue: 'XXXXX1234X' }];
  const { values } = overlayLines({ sections: [sec] }, original, lines);
  assert.deepEqual(sectionBody(sec, values.PROPOSER, original.PROPOSER, new Set(), [], lines).values, { pan: 'XXXXX1234X' });
  assert.deepEqual(sectionBody(sec, values.PROPOSER, original.PROPOSER, new Set(), [], []).values, {});
  assert.equal(savedPanEcho(lines, sec, 'pan', undefined, 'XXXXX1234X'), true);
  assert.equal(savedPanEcho(lines, sec, 'pan', undefined, 'ABCDF1234F'), false);
});

test('a failed decision sends the fields the status card does not show to their cards and the banner', () => {
  assert.equal(owningCard('reasonIds'), 'details');
  assert.equal(owningCard('grossPremium'), 'premium');
  assert.equal(owningCard('paymentNow.paidOn'), 'premium');
  assert.equal(owningCard('rcTransferOn'), 'transfer');
  assert.equal(owningCard('newProposer.spoc.pan'), 'transfer');
  assert.equal(owningCard('INSURED_MEMBER[u1].dob'), 'section-INSURED_MEMBER');
  assert.equal(owningCard('lines'), undefined);
  const r = splitDecisionErrors({ endorsementNumber: 'n', grossPremium: 'g', lines: 'No detail has changed yet.', 'documents.d1': 'Please upload the X.', documents: 'Please upload the X.' });
  assert.deepEqual(r.own, { endorsementNumber: 'n', documents: 'Please upload the X.' });
  assert.deepEqual(r.byCard, { premium: { grossPremium: 'g' }, documents: { 'documents.d1': 'Please upload the X.' } });
  assert.deepEqual(r.messages, ['g', 'No detail has changed yet.']);
});

test('the transfer card keeps the saved middle name, point of contact and other details, and sends them back', () => {
  const saved = { mode: 'NEW', newProposer: { type: 'ORGANISATION', legalName: 'Acme', gstin: '27AAAAA0000A1Z5', spoc: { type: 'PERSON', firstName: 'Ravi', mobile: '9876543210', pan: 'XXXXX1234X', middleName: 'K' } }, rcTransferOn: '2026-11-01' };
  const o = ownerOf(saved);
  assert.equal(o.person.spoc.firstName, 'Ravi');
  const sent = proposerInput(o.person);
  assert.equal(sent.gstin, '27AAAAA0000A1Z5');
  assert.deepEqual(sent.spoc, { middleName: 'K', type: 'PERSON', firstName: 'Ravi', lastName: undefined, mobile: '9876543210', email: undefined, pan: 'XXXXX1234X' });
  const person = ownerOf({ mode: 'NEW', newProposer: { type: 'PERSON', firstName: 'A', middleName: 'B', mobile: '9876543210' } });
  assert.equal(proposerInput(person.person).middleName, 'B');
});

test('the form opens on the first step still missing something, or the one the URL names', () => {
  const steps = ['details', 'changes', 'premium', 'documents', 'status'];
  const fresh = { reasons: [{ reasonId: 'r1', name: 'Change address' }], premiumChange: 'NONE', lines: [], documents: { slots: [], supporting: [] } };
  assert.equal(firstOpenStep(fresh, steps), 'changes', 'a draft just started from its reasons opens on Changes');
  assert.equal(firstOpenStep({ ...fresh, premiumChange: undefined }, steps), 'details');
  const changed = { ...fresh, lines: [{ id: 'l1' }] };
  assert.equal(firstOpenStep(changed, steps), 'documents', 'no premium change: Premium needs nothing');
  assert.equal(firstOpenStep({ ...changed, premiumChange: 'EXTRA' }, steps), 'premium');
  assert.equal(firstOpenStep({ ...changed, premiumChange: 'EXTRA', premium: { grossPremium: 1180 } }, steps), 'documents');
  const lettered = { ...changed, documents: { letterDocumentId: 'd1', slots: [{ name: 'Address proof', mandatory: true, reasons: [], reasonDocumentIds: [] }], supporting: [] } };
  assert.equal(firstOpenStep(lettered, steps), 'documents', 'a mandatory document is still missing');
  assert.equal(firstOpenStep({ ...lettered, documents: { ...lettered.documents, slots: [{ ...lettered.documents.slots[0], attached: { id: 'd2', name: 'x' } }] } }, steps), 'status');
  assert.equal(firstOpenStep(fresh, ['details', 'premium', 'documents', 'status']), 'documents', 'a form without Changes skips it');
  assert.equal(stepFromParam('premium', steps), 'premium');
  assert.equal(stepFromParam('transfer', steps), undefined, 'a step the form does not have');
  assert.equal(stepFromParam(null, steps), undefined);
});

test('the chosen reasons pick the sections Changes shows first; Other shows them all', () => {
  const reasons = [{ id: 'a', suggestedSections: ['PROPOSER'] }, { id: 'b', suggestedSections: ['INSURED_MEMBER', 'PREMIUM'] }, { id: 'c', suggestedSections: [] }];
  assert.deepEqual([...reasonSections(reasons, ['a', 'b'], false)], ['PROPOSER', 'INSURED_MEMBER', 'PREMIUM']);
  assert.equal(reasonSections(reasons, ['a'], true), undefined);
  assert.equal(reasonSections(reasons, ['c'], false), undefined, 'reasons pointing nowhere show every section');
  assert.equal(reasonSections(reasons, [], false), undefined);
});
