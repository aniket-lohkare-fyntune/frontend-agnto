import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyValues, toFormPayload } from '../src/features/forms/values.ts';

test('existing insured customer IDs survive form initialization and booking/section serialization', () => {
  const definition = { sections: [{ code: 'INSURED_MEMBER', repeatable: true, minItems: 0, fields: [{ key: 'member_first_name', valueType: 'TEXT', editable: true }] }] };
  const stored = { INSURED_MEMBER: { items: [{ id: 'insured-item', partyId: 'existing-customer', values: { member_first_name: 'Asha' } }] } };
  const initialized = emptyValues(definition, stored);
  assert.equal(initialized.INSURED_MEMBER.items[0].partyId, 'existing-customer');
  assert.deepEqual(toFormPayload(definition, initialized).INSURED_MEMBER.items[0], stored.INSURED_MEMBER.items[0]);
});
