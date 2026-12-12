import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeRules, actionsWithRules, conditionsText, fieldSections, labelLookup, listText, ruleGroups, ruleSentence, sectionFacts, words } from '../src/features/platform/registry/model.ts';

const field = (key, label, rules = [], extra = {}) => ({ key, label, valueType: 'TEXT', sectionCode: 'S', sequence: 1, requiredOn: [], captureStage: 'PROPOSAL', minimal: false, editable: true, visibleWhen: [], endorsable: false, correctable: false, carriedOnRenewal: false, searchable: false, reportable: false, storageKind: 'COLUMN', rules, ...extra });
const rule = (kind, token, action, parameters = {}) => ({ kind, token, action, parameters, errorCode: 'X', requires: false });
const section = (code, fields, extra = {}) => ({ code, label: code, ownerScope: 'RECORD', repeatable: false, minItemsOn: [], itemTitleKeys: [], visibleWhen: [], fields, ...extra });

const view = {
  lob: 'TERM',
  sections: [
    section('POLICY', [
      field('cover_starts_on', 'Cover starts on'),
      field('cover_ends_on', 'Cover ends on', [rule('DATE_ORDER', 'date-order', 'SUBMIT', { earlierKey: 'cover_ends_on', laterKey: 'cover_starts_on', allowEqual: true }), rule('MYSTERY', 'mystery-rule', 'ISSUE', { a: [1, 2] })]),
      field('previous_policy_no', 'Previous policy number', [rule('PREVIOUS_POLICY', 'previous-policy', 'ISSUE', { businessTypes: ['RENEWAL', 'BREAK_IN'] })]),
    ]),
    section('LIFE', [field('life_name', 'Life assured name', [rule('MAX_ONE_ITEM', 'single-life-assured', 'SUBMIT')])], { repeatable: true, itemLabel: 'Life assured', minItems: 1, minItemsOn: ['SUBMIT'], maxItems: 3 }),
  ],
};

test('wordsAndListsReadAsPlainText', () => {
  assert.equal(words('BREAK_IN'), 'Break in');
  assert.equal(listText([]), '');
  assert.equal(listText(['a']), 'a');
  assert.equal(listText(['a', 'b']), 'a or b');
  assert.equal(listText(['a', 'b', 'c']), 'a, b or c');
});

test('ruleSentencesUseTheRulesParametersAndFieldLabels', () => {
  const labelOf = labelLookup(view);
  assert.equal(labelOf('cover_starts_on'), 'Cover starts on');
  assert.equal(labelOf('business_type'), 'Business type');
  assert.equal(ruleSentence(rule('PREVIOUS_POLICY', 't', 'ISSUE', { businessTypes: ['RENEWAL', 'BREAK_IN'] }), labelOf), 'Required when the business type is Renewal or Break in.');
  assert.equal(ruleSentence(rule('MAX_ONE_ITEM', 'single-life-assured', 'SUBMIT'), labelOf), 'Only one item allowed in this section.');
  assert.equal(ruleSentence(rule('DATE_ORDER', 't', 'SUBMIT', { earlierKey: 'cover_ends_on', laterKey: 'cover_starts_on', allowEqual: true }), labelOf), 'Cover starts on must be on or after Cover ends on.');
  assert.equal(ruleSentence(rule('NOMINEE_SHARE_TOTAL', 't', 'SUBMIT', { total: '100' }), labelOf), 'The shares of all items in this section add up to 100%. Only items where this field is shown count, and the check waits until every share is filled in.');
  assert.equal(ruleSentence(rule('SUM_TOTAL', 't', 'SUBMIT', { partKeys: ['cover_starts_on', 'cover_ends_on'] }), labelOf), 'Must equal the sum of Cover starts on and Cover ends on.');
  assert.match(ruleSentence(rule('CONTINUITY', 't', 'SUBMIT', { previousEndKey: 'cover_ends_on', continuousBusinessTypes: ['RENEWAL'], gapBusinessTypes: ['BREAK_IN'] }), labelOf), /Renewal must start no later than the day after Cover ends on\. Break in must start later/);
});

test('everyKnownKindHasAPlainSentenceAndAnUnknownKindShowsItsToken', () => {
  const labelOf = labelLookup(view);
  for (const kind of ['PREVIOUS_POLICY', 'REQUIRED_UNLESS_BUSINESS_TYPE', 'REQUIRED_IF_MINOR_NOMINEE', 'REQUIRED_IF_CERTIFICATE_PRODUCT', 'PLAN_TERM', 'DATE_ORDER', 'CONTINUITY', 'NOMINEE_SHARE_TOTAL', 'MAX_ONE_ITEM_ON_PLAN', 'MAX_ONE_ITEM', 'ACTIVE_TP_COVERS_OD', 'GROSS_PREMIUM_TOTAL', 'MAX_ONE_ITEM_WHEN', 'PROPOSER_TYPE', 'SUM_TOTAL']) {
    const text = ruleSentence(rule(kind, 'tok', 'SUBMIT', {}), labelOf);
    assert.ok(text.length > 10 && !text.startsWith('Rule:'), kind);
  }
  assert.equal(ruleSentence(rule('BRAND_NEW', 'brand-new', 'SUBMIT', {}), labelOf), 'Rule: brand-new.');
});

test('conditionsReadAsAndedSentences', () => {
  const labelOf = labelLookup(view);
  assert.equal(conditionsText([{ key: 'cover_starts_on', in: ['NEW', 'RENEWAL'] }, { key: 'plan', has: ['A'] }], labelOf), 'Cover starts on is New or Renewal and Plan includes A');
});

test('rulesAreGroupedByKindAndFilteredByActionAndWord', () => {
  const groups = ruleGroups(view, '', undefined);
  assert.deepEqual(groups.map((g) => g.kind), ['DATE_ORDER', 'MYSTERY', 'PREVIOUS_POLICY', 'MAX_ONE_ITEM']);
  assert.equal(groups[1].title, 'mystery-rule');
  assert.deepEqual(ruleGroups(view, '', 'ISSUE').map((g) => g.kind), ['MYSTERY', 'PREVIOUS_POLICY']);
  assert.deepEqual(ruleGroups(view, 'previous', undefined).map((g) => g.kind), ['PREVIOUS_POLICY']);
  assert.deepEqual(ruleGroups(view, 'life_name', undefined).map((g) => g.kind), ['MAX_ONE_ITEM']);
  assert.deepEqual(actionsWithRules(view), ['SUBMIT', 'ISSUE']);
});

test('fieldSearchKeepsOnlySectionsWithAMatch', () => {
  assert.equal(fieldSections(view, '').length, 2);
  const found = fieldSections(view, 'LIFE_NAME');
  assert.deepEqual(found.map((s) => s.code), ['LIFE']);
  assert.deepEqual(fieldSections(view, 'nothing here'), []);
});

test('sectionFactsShowItemLimits', () => {
  const labelOf = labelLookup(view);
  assert.deepEqual(sectionFacts(view.sections[0], labelOf), []);
  assert.deepEqual(sectionFacts(view.sections[1], labelOf), ['1 to 3 life assureds on Submit']);
});

test('sameRuleOnSeveralActionsIsOneRowWithAllItsActions', () => {
  const merged = field('x', 'X', [rule('PREVIOUS_POLICY', 'p', 'ISSUE', { b: 1, a: 2 }), rule('PREVIOUS_POLICY', 'p', 'SUBMIT', { a: 2, b: 1 }), rule('PREVIOUS_POLICY', 'p', 'SUBMIT', { a: 3 })]);
  const rules = mergeRules(merged.rules);
  assert.equal(rules.length, 2);
  assert.deepEqual(rules[0].actions, ['SUBMIT', 'ISSUE']);
  const v = { lob: 'TERM', sections: [section('S', [merged])] };
  assert.equal(ruleGroups(v, '', undefined)[0].entries.length, 2);
  assert.equal(ruleGroups(v, '', 'ISSUE')[0].entries.length, 1);
});
