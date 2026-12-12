import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareValue, fieldVisible, toSectionPayload, blankValue, itemTitle, referenceLabels, isBlank } from '../src/features/forms/values.ts';
import { toggleOption } from '../src/ui/optionList.ts';

const ref = (id, text = id) => ({ id, text });
const cover = { key: 'property_cover_type', valueType: 'REFERENCE', uiConfig: { multiple: true }, editable: true };
const section = {
  code: 'LOCATION', repeatable: false,
  fields: [
    cover,
    { key: 'structure_sum_insured', valueType: 'DECIMAL', editable: true, visibleWhen: { key: 'property_cover_type', has: ['STRUCTURE'] } },
    { key: 'either', valueType: 'DECIMAL', editable: true, visibleWhen: { key: 'property_cover_type', has: ['STRUCTURE', 'CONTENT'] } },
    { key: 'single', valueType: 'DECIMAL', editable: true, visibleWhen: { key: 'property_cover_type', in: ['STRUCTURE'] } },
  ],
};
const def = { sections: [section] };
const values = (list) => ({ LOCATION: { values: { property_cover_type: list, structure_sum_insured: '100', either: '5', single: '1' } } });
const visible = (list, key) => fieldVisible(def, values(list), section, section.fields.find((f) => f.key === key));

test('has is true when the list contains any listed value', () => {
  assert.equal(visible([ref('STRUCTURE')], 'structure_sum_insured'), true);
  assert.equal(visible([ref('CONTENT')], 'structure_sum_insured'), false);
  assert.equal(visible([ref('CONTENT')], 'either'), true);
  assert.equal(visible([ref('CONTENT'), ref('STRUCTURE')], 'either'), true);
  assert.equal(visible([], 'either'), false);
  assert.equal(visible(null, 'either'), false);
});

test('in never matches a multi-select list, even one with a single id', () => {
  assert.equal(visible([ref('STRUCTURE'), ref('CONTENT')], 'single'), false);
  assert.equal(visible([ref('STRUCTURE')], 'single'), false);
});

test('a list compares as its distinct ids', () => {
  assert.equal(compareValue([ref('A'), ref('B'), ref('A')]), 'A\u001fB\u001f');
  assert.equal(compareValue([]), '');
});

test('payload sends a list, dedupes, drops blanks, and empty is null', () => {
  const body = (list) => toSectionPayload(def, values(list), 'LOCATION').values.property_cover_type;
  assert.deepEqual(body([ref('A'), ref('A'), { text: '  ' }, { text: ' Bank ' }]), [{ id: 'A', text: 'A' }, { text: 'Bank' }]);
  assert.equal(body([]), null);
  assert.deepEqual(body([{ text: 'HDFC Bank' }, { text: 'hdfc bank ' }]), [{ text: 'HDFC Bank' }]);
});

test('a list of blanks is blank', () => {
  assert.equal(isBlank([{ text: ' ' }]), true);
  assert.equal(isBlank([ref('A')]), false);
});

test('a multi field starts as an empty list', () => {
  assert.deepEqual(blankValue(cover), []);
});

test('a list renders as comma-joined labels', () => {
  assert.equal(referenceLabels([ref('A', 'Structure'), ref('B', 'Content')]), 'Structure, Content');
  assert.equal(itemTitle({ itemTitleKeys: ['property_cover_type'] }, { values: { property_cover_type: [ref('A', 'Structure'), ref('B', 'Content')] } }, 0), 'Structure, Content');
});

test('toggling adds, then removes, a picked option', () => {
  const once = toggleOption([], ref('A'));
  assert.deepEqual(once, [ref('A')]);
  assert.deepEqual(toggleOption(once, { id: 'A' }), []);
  assert.deepEqual(toggleOption(once, { text: 'Bank' }).length, 2);
});
