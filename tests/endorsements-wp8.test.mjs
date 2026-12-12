import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

/** These modules import others without file extensions, so they are bundled the way vite does. */
async function load(entry) {
  const out = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
}
const { originalMark, originalFormValues, addedIds, hasDifferences, premiumLine, endorsementsBadge, endorsementHistory, sectionPath } = await load('src/features/policies/endorsed.ts');
const { draftResults, profileResults, actionable, hasFollowUps, profileGroups, toggled, withSequence } = await load('src/features/endorsements/followUps.ts');
const { blankReason, prefillFromOther, reasonProblems, createBody, updateBody, commonSections, usableSections, reasonForm, serverProblems, documentsText, fieldsBySection } = await load('src/features/platform/reasons/model.ts');
const { sectionBody } = await load('src/features/endorsements/sectionDiff.ts');

const ov = {
  endorsementId: 'e1',
  values: { PROPOSER: { city: 'Pune', alt_mobile: null }, 'INSURED_MEMBER[m1]': { first: 'Rav' } },
  blankFields: { PROPOSER: ['email'] },
  addedItems: [{ sectionCode: 'INSURED_MEMBER', itemId: 'm2' }],
  removedItems: [{ sectionCode: 'NOMINEE', itemId: 'n1', values: { name: 'Old nominee' } }],
};

test('a changed field has its original value, a blank original is marked, an untouched field has none', () => {
  assert.deepEqual(originalMark(ov, 'PROPOSER', undefined, 'city'), { original: 'Pune' });
  assert.deepEqual(originalMark(ov, 'INSURED_MEMBER', 'm1', 'first'), { original: 'Rav' });
  assert.deepEqual(originalMark(ov, 'PROPOSER', undefined, 'email'), { original: undefined });
  assert.equal(originalMark(ov, 'PROPOSER', undefined, 'name'), undefined);
  assert.equal(originalMark(null, 'PROPOSER', undefined, 'city'), undefined);
  assert.equal(sectionPath('INSURED_MEMBER', 'm1'), 'INSURED_MEMBER[m1]');
  assert.deepEqual([...addedIds(ov)], ['m2']);
});

test('the original reading puts values back, drops added members and appends removed ones, leaving the policy as it is', () => {
  const current = {
    PROPOSER: { values: { city: 'Mumbai', email: 'a@x.in', name: 'Asha' } },
    INSURED_MEMBER: { values: {}, items: [{ id: 'm1', values: { first: 'Ravi' } }, { id: 'm2', values: { first: 'Meera' } }] },
    NOMINEE: { values: {}, items: [{ id: 'n2', values: { name: 'New nominee' } }] },
  };
  const before = JSON.stringify(current);
  const original = originalFormValues(current, ov);
  assert.equal(original.PROPOSER.values.city, 'Pune');
  assert.equal(original.PROPOSER.values.email, null);
  assert.equal(original.PROPOSER.values.name, 'Asha');
  assert.deepEqual(original.INSURED_MEMBER.items.map((i) => [i.id, i.values.first]), [['m1', 'Rav']]);
  assert.deepEqual(original.NOMINEE.items.map((i) => i.id), ['n2', 'n1']);
  assert.equal(original.NOMINEE.items[1].values.name, 'Old nominee');
  assert.equal(JSON.stringify(current), before);
  assert.equal(originalFormValues(current, null), current);
});

test('the premium line appears only when endorsements moved money', () => {
  assert.equal(premiumLine(10000, undefined), undefined);
  assert.equal(premiumLine(10000, { extra: 0, refund: 0 }), undefined);
  assert.equal(premiumLine(10000, { extra: 500, refund: 200 }), 'Premium: original ₹10,000 · endorsements +₹500 / −₹200');
  assert.equal(premiumLine(10000, { extra: 500, refund: null }), 'Premium: original ₹10,000 · endorsements +₹500');
  assert.equal(premiumLine(10000, { extra: null, refund: 1250.5 }), 'Premium: original ₹10,000 · endorsements −₹1,250.50');
  assert.equal(premiumLine(null, { extra: 100 }), 'Premium: original — · endorsements +₹100');
});

test('the policy list badge counts approved and open endorsements', () => {
  assert.equal(endorsementsBadge(0, 0), undefined);
  assert.equal(endorsementsBadge(undefined, undefined), undefined);
  assert.equal(endorsementsBadge(2, 0), 'Endorsements 2');
  assert.equal(endorsementsBadge(0, 1), 'Endorsements 0 · 1 open');
  assert.equal(endorsementsBadge(3, 1), 'Endorsements 3 · 1 open');
});

test('the history numbers approved endorsements oldest first and tags the newest as Latest, newest on top', () => {
  const t = [
    { kind: 'ENDORSEMENT', occurredAt: '2026-11-20T10:00:00Z', endorsement: { endorsementId: 'b' } },
    { kind: 'STATUS', occurredAt: '2026-11-19T10:00:00Z' },
    { kind: 'ENDORSEMENT', occurredAt: '2026-11-10T10:00:00Z', endorsement: { endorsementId: 'a' } },
  ];
  const h = endorsementHistory(t);
  assert.deepEqual(h.map((e) => [e.endorsement.endorsementId, e.ordinal, e.latest]), [['b', 2, true], ['a', 1, false]]);
  assert.deepEqual(endorsementHistory(undefined), []);
});

test('follow-up results: created drafts link to the endorsement, refused policies show the reason, applied lines are counted', () => {
  const drafts = draftResults({
    created: [{ policyId: 'p1', policyNumber: 'POL-1', endorsementId: 'e9' }],
    refused: [{ policyId: 'p2', policyNumber: 'POL-2', code: 'POLICY_NOT_ENDORSABLE', message: 'This policy cannot be endorsed.' }, { policyId: 'p3', code: 'X' }],
  });
  assert.deepEqual(drafts.map((d) => [d.subject, d.ok, d.text, d.endorsementId]), [
    ['POL-1', true, 'Draft created', 'e9'],
    ['POL-2', false, 'This policy cannot be endorsed.', undefined],
    ['Policy', false, 'X', undefined],
  ]);
  const lines = [{ lineId: 'l1', fieldLabel: 'City', itemTitle: 'Asha' }];
  const done = profileResults({ applied: ['l2', 'l3'], refused: [{ lineId: 'l1', message: 'Not allowed' }] }, lines);
  assert.deepEqual(done.map((d) => [d.ok, d.subject, d.text]), [[true, 'Customer profile', 'Updated 2 values'], [false, 'City · Asha', 'Not allowed']]);
  assert.equal(profileResults({ applied: ['l1'], refused: [] }, lines)[0].text, 'Updated 1 value');
});

test('follow-ups are offered only for what the caller may do, grouped per customer', () => {
  const f = { canUpdateProfile: false, canRaise: true, profile: [{ lineId: 'a', partyId: 'x' }], siblings: [{ policyId: 'p', lines: [] }] };
  assert.deepEqual(actionable(f).profile, []);
  assert.equal(actionable(f).siblings.length, 1);
  assert.equal(hasFollowUps(f), true);
  assert.equal(hasFollowUps({ ...f, canRaise: false }), false);
  assert.equal(hasFollowUps(undefined), false);
  const g = profileGroups([{ lineId: '1', partyId: 'x', partyName: 'Asha' }, { lineId: '2', partyId: 'y' }, { lineId: '3', partyId: 'x' }]);
  assert.deepEqual(g.map((x) => [x.partyId, x.lines.length]), [['x', 2], ['y', 1]]);
  assert.deepEqual([...toggled(new Set(['a']), 'b')], ['a', 'b']);
  assert.deepEqual([...toggled(new Set(['a', 'b']), 'a')], ['b']);
});

test('multi-line create sends one body for every ticked line, with documents and sections', () => {
  const f = { ...blankReason('HEALTH'), lobs: ['HEALTH', 'TERM'], name: '  Bank NOC added ', helpText: ' Attach the NOC ', sections: ['VEHICLE'], sortOrder: '5',
    documents: [{ name: ' Bank NOC ', mandatory: true }, { name: 'RC copy', mandatory: false }] };
  assert.deepEqual(reasonProblems(f, 'create'), {});
  assert.deepEqual(createBody(f), {
    lobs: ['HEALTH', 'TERM'], name: 'Bank NOC added', helpText: 'Attach the NOC', suggestedSections: ['VEHICLE'], sortOrder: 5,
    documents: [{ name: 'Bank NOC', mandatory: true }, { name: 'RC copy', mandatory: false }],
  });
  const blank = createBody({ ...blankReason('HEALTH'), name: 'X' });
  assert.equal('helpText' in blank, false);
  assert.equal('sortOrder' in blank, false);
  assert.deepEqual(blank.suggestedSections, []);
});

test('reason form problems: lines, name, documents and order', () => {
  assert.equal(reasonProblems(blankReason(), 'create').lobs, 'Choose at least one line of business.');
  assert.equal(reasonProblems({ ...blankReason('HEALTH') }, 'create').name, 'Please enter the reason.');
  assert.equal(reasonProblems({ ...blankReason('HEALTH'), name: 'x'.repeat(61) }, 'create').name, 'The reason is at most 60 characters.');
  const p = reasonProblems({ ...blankReason('HEALTH'), name: 'ok', sortOrder: 'x', documents: [{ name: ' ', mandatory: false }, { name: 'A', mandatory: false }, { name: 'a', mandatory: true }] }, 'create');
  assert.equal(p.sortOrder, 'The order is a whole number from 0.');
  assert.equal(p['documents.0'], 'Please name the document.');
  assert.equal(p['documents.2'], 'This document is listed twice.');
  // Editing does not ask for a line: it never changes.
  assert.equal(reasonProblems({ ...blankReason(), name: 'ok' }, 'edit').lobs, undefined);
});

test('editing sends the version, clears a blank help text, and round-trips a saved reason', () => {
  const row = { id: 'r1', lob: 'HEALTH', name: 'Change address', helpText: null, suggestedSections: ['PROPOSER'], active: true, sortOrder: 3, version: 7,
    documents: [{ id: 'd2', name: 'B', mandatory: false, sortOrder: 2 }, { id: 'd1', name: 'A', mandatory: true, sortOrder: 1 }] };
  const f = reasonForm(row);
  assert.deepEqual(f.documents, [{ name: 'A', mandatory: true }, { name: 'B', mandatory: false }]);
  assert.deepEqual(updateBody({ ...f, active: false }, row.version), {
    version: 7, name: 'Change address', helpText: '', suggestedSections: ['PROPOSER'], active: false, sortOrder: 3,
    documents: [{ name: 'A', mandatory: true }, { name: 'B', mandatory: false }],
  });
});

test('"Add as reason" prefills the form from an Other text and cuts it to the name limit', () => {
  const f = prefillFromOther({ lob: 'TERM', text: `  ${'y'.repeat(80)} ` });
  assert.deepEqual(f.lobs, ['TERM']);
  assert.equal(f.name.length, 60);
  assert.equal(prefillFromOther({ lob: 'HEALTH', text: ' Spouse added late ' }).name, 'Spouse added late');
});

test('a multi-line create offers only sections every line has; server field errors land on the form fields', () => {
  const a = [{ code: 'PROPOSER', label: 'Proposer' }, { code: 'VEHICLE', label: 'Vehicle' }];
  const b = [{ code: 'PROPOSER', label: 'Proposer' }, { code: 'NOMINEE', label: 'Nominee' }];
  assert.deepEqual(commonSections([a, b]).map((s) => s.code), ['PROPOSER']);
  assert.deepEqual(commonSections([a]).map((s) => s.code), ['PROPOSER', 'VEHICLE']);
  assert.deepEqual(commonSections([]), []);
  assert.deepEqual(serverProblems([{ field: 'suggestedSections', message: 'HEALTH has no section VEHICLE' }, { field: 'documents[1].name', message: 'Twice' }]), { sections: 'HEALTH has no section VEHICLE', 'documents.1': 'Twice' });
  assert.equal(documentsText([]), undefined);
  assert.equal(documentsText([{ mandatory: true }, { mandatory: false }]), '2 documents · 1 required');
});

test('endorsable fields are filtered per section by word and state', () => {
  const rules = {
    sections: [{ code: 'A', label: 'A' }, { code: 'B', label: 'B' }],
    fields: [
      { sectionCode: 'A', key: 'x', label: 'City', endorsable: true }, { sectionCode: 'A', key: 'y', label: 'Pincode', endorsable: false },
      { sectionCode: 'B', key: 'z', label: 'Chassis', endorsable: false },
    ],
  };
  assert.deepEqual(fieldsBySection(rules, '', undefined).map((s) => [s.code, s.fields.length]), [['A', 2], ['B', 1]]);
  assert.deepEqual(fieldsBySection(rules, '', 'endorsable').map((s) => [s.code, s.fields.length]), [['A', 1]]);
  assert.deepEqual(fieldsBySection(rules, 'chas', undefined).map((s) => s.code), ['B']);
});

test('nominees of a member being removed are left out of the section body', () => {
  const field = { key: 'name', label: 'Name', valueType: 'TEXT', editable: true, requiredOn: [] };
  const nominee = { code: 'NOMINEE', label: 'Nominees', repeatable: true, fields: [field] };
  const was = { values: {}, items: [{ id: 'n1', insuredItemId: 'm1', values: { name: 'Old' } }, { id: 'n2', values: { name: 'Keep' } }] };
  const now = { values: {}, items: [{ id: 'n1', insuredItemId: 'm1', values: { name: 'Edited' } }, { id: 'n2', values: { name: 'Edited too' } }] };
  assert.deepEqual(sectionBody(nominee, now, was, new Set()).items.map((i) => i.id), ['n1', 'n2']);
  assert.deepEqual(sectionBody(nominee, now, was, new Set(), [], [], new Set(['m1'])).items.map((i) => i.id), ['n2']);
});

test('the toggle needs a real difference; a refused policy is named from the offered ones; results get unique keys', () => {
  assert.equal(hasDifferences(null), false);
  assert.equal(hasDifferences({ values: { PROPOSER: {} }, blankFields: { PROPOSER: [] }, addedItems: [], removedItems: [] }), false);
  assert.equal(hasDifferences({ values: { PROPOSER: { city: 'Pune' } } }), true);
  assert.equal(hasDifferences({ blankFields: { PROPOSER: ['email'] } }), true);
  assert.equal(hasDifferences({ originalProposerPartyId: 'p' }), true);
  const refused = draftResults({ created: [], refused: [{ policyId: 'p9', code: 'FOLLOW_UP_NOT_AVAILABLE', message: 'Handled already.' }] }, [{ policyId: 'p9', policyNumber: 'POL-9' }]);
  assert.equal(refused[0].subject, 'POL-9');
  const a = withSequence(refused, 1)[0].key;
  const b = withSequence(refused, 2)[0].key;
  assert.notEqual(a, b);
});

test('a reason can suggest only sections an endorsement can act in', () => {
  const rules = { sections: [{ code: 'A', label: 'A', canAdd: false, canRemove: false }, { code: 'B', label: 'B', canAdd: true, canRemove: false }, { code: 'C', label: 'C', canAdd: false, canRemove: false }],
    fields: [{ sectionCode: 'A', endorsable: true }, { sectionCode: 'C', endorsable: false }] };
  assert.deepEqual(usableSections(rules).map((s) => s.code), ['A', 'B']);
});
