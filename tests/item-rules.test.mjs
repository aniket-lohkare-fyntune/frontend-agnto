import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canRemoveItem, effectiveMaxItems, selfMemberValues } from '../src/features/forms/values.ts';

const members = { code: 'INSURED_MEMBER', repeatable: true, minItems: 1, maxOneItemPlanTypes: ['INDIVIDUAL'], fields: ['member_relation', 'member_first_name', 'member_dob', 'member_gender'].map((key) => ({ key })) };
const proposer = { code: 'PROPOSER', fields: ['proposer_first_name', 'proposer_middle_name', 'proposer_dob', 'proposer_gender'].map((key) => ({ key })) };
const nominee = { code: 'NOMINEE', repeatable: true, minItems: 1, minItemsOn: ['SUBMIT'], fields: [] };

test('individual plan caps members at one', () => {
  assert.equal(effectiveMaxItems(members, { plan_type: 'INDIVIDUAL' }), 1);
  assert.equal(effectiveMaxItems(members, { plan_type: 'FAMILY_FLOATER' }), undefined);
  assert.equal(effectiveMaxItems(members, {}), undefined);
});

test('remove respects the floor and keeps the first nominee', () => {
  assert.equal(canRemoveItem(members, 'SUBMIT', 1, 0), false);
  assert.equal(canRemoveItem(members, 'SUBMIT', 2, 1), true);
  assert.equal(canRemoveItem(nominee, 'SAVE', 2, 0), true);
  assert.equal(canRemoveItem(nominee, 'SAVE', 1, 0), false);
  assert.equal(canRemoveItem(nominee, 'SAVE', 2, 1), true);
  assert.equal(canRemoveItem(nominee, 'ISSUE', 1, 0), false);
});

test('self member copies shared proposer fields only', () => {
  const p = { proposer_first_name: 'Asha', proposer_middle_name: 'K', proposer_dob: '1990-01-02', proposer_gender: { id: 'FEMALE', text: 'Female' } };
  assert.deepEqual(selfMemberValues(members, proposer, { member_relation: { id: 'SELF' } }, p), { member_first_name: 'Asha', member_dob: '1990-01-02', member_gender: { id: 'FEMALE', text: 'Female' } });
  assert.deepEqual(selfMemberValues(members, proposer, { member_relation: { id: 'SPOUSE' } }, p), {});
  assert.deepEqual(selfMemberValues(members, undefined, { member_relation: { id: 'SELF' } }, p), {});
  assert.deepEqual(selfMemberValues(members, proposer, { member_relation: { id: 'SELF' } }, { proposer_first_name: '' }), {});
});
