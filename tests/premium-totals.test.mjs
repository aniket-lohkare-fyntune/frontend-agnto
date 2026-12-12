import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inferredBasePremium, premiumAmounts, premiumTotalsAfterEdit, premiumTotalsMatch } from '../src/features/forms/values.ts';

const premium = {
  code: 'PREMIUM',
  fields: [
    { key: 'od_premium', visibleWhen: { key: 'cover_kind', in: ['PACKAGE', 'OD_ONLY'] } },
    { key: 'tp_premium', visibleWhen: { key: 'cover_kind', in: ['PACKAGE', 'TP_ONLY'] } },
    { key: 'addon_premium', visibleWhen: { key: 'addons_taken', in: ['true'] } },
    { key: 'discount_amount' },
    { key: 'tax_amount' },
  ],
};
const definition = { sections: [{ code: 'COVERAGE', fields: [{ key: 'addons_taken' }] }, premium] };
const amounts = (values, { addOns = true, coverKind = 'PACKAGE' } = {}) => premiumAmounts(definition, premium, {
  PREMIUM: { values },
  COVERAGE: { values: { addons_taken: addOns } },
}, { cover_kind: coverKind });

test('partial component edits and formatting changes preserve quoted totals', () => {
  const partial = { od_premium: '100', tp_premium: '', tax_amount: '18' };
  assert.equal(premiumTotalsAfterEdit(amounts(partial), amounts({ ...partial, od_premium: '110.00' })), undefined);
  assert.equal(premiumTotalsAfterEdit(amounts(partial), amounts({ ...partial, od_premium: '100.00' })), undefined);
});

test('removing a principal clears both derived totals; removing GST clears only gross', () => {
  const complete = { od_premium: '100', tp_premium: '20', tax_amount: '18' };
  const blank = { net_premium: '', gross_premium: '' };
  assert.deepEqual(premiumTotalsAfterEdit(amounts(complete), amounts({ ...complete, od_premium: '' })), blank);
  assert.deepEqual(premiumTotalsAfterEdit(amounts(complete), amounts({ ...complete, tax_amount: '' })),
    { net_premium: '120.00', gross_premium: '' });
  assert.deepEqual(premiumTotalsAfterEdit(amounts(complete), amounts({ ...complete, tax_amount: '0' })),
    { net_premium: '120.00', gross_premium: '120.00' });
});

test('totals omit hidden components and add and subtract exact paise', () => {
  const complete = { od_premium: '100.01', tp_premium: '20.02', addon_premium: '10', discount_amount: '0.02', tax_amount: '18.09' };
  assert.deepEqual(premiumTotalsAfterEdit(amounts(complete), amounts(complete, { addOns: false })),
    { net_premium: '120.01', gross_premium: '138.10' });
  assert.deepEqual(premiumTotalsAfterEdit(amounts(complete), amounts(complete, { coverKind: 'OD_ONLY' })),
    { net_premium: '109.99', gross_premium: '128.08' });
});

test('a property policy adds its terrorism premium into the net', () => {
  const property = { code: 'PREMIUM', fields: [{ key: 'base_premium' }, { key: 'addon_premium' }, { key: 'terrorism_premium' }, { key: 'tax_amount' }] };
  const def = { sections: [property] };
  const read = (values) => premiumAmounts(def, property, { PREMIUM: { values } }, {});
  const complete = { base_premium: '1000', addon_premium: '100', terrorism_premium: '50', tax_amount: '207' };
  assert.deepEqual(premiumTotalsAfterEdit(read({ ...complete, terrorism_premium: '' }), read(complete)),
    { net_premium: '1150.00', gross_premium: '1357.00' });
});

test('a marine policy adds its war and SRCC premium into the net and the base is inferred without it', () => {
  const marine = { code: 'PREMIUM', fields: [{ key: 'base_premium' }, { key: 'addon_premium' },
    { key: 'war_srcc_premium', visibleWhen: { key: 'cargo_war_srcc', in: ['true'] } }, { key: 'tax_amount' }] };
  const def = { sections: [{ code: 'CARGO', fields: [{ key: 'cargo_war_srcc' }] }, marine] };
  const values = (premium, war = true) => ({ PREMIUM: { values: premium }, CARGO: { values: { cargo_war_srcc: war } } });
  const read = (premium, war) => premiumAmounts(def, marine, values(premium, war), {});
  const complete = { base_premium: '1000', addon_premium: '100', war_srcc_premium: '25', tax_amount: '202.50' };
  assert.deepEqual(premiumTotalsAfterEdit(read({ ...complete, war_srcc_premium: '' }), read(complete)),
    { net_premium: '1125.00', gross_premium: '1327.50' });
  // Without war cover the line is hidden and leaves the net alone.
  assert.deepEqual(premiumTotalsAfterEdit(read({ ...complete, base_premium: '' }, false), read(complete, false)),
    { net_premium: '1100.00', gross_premium: '1302.50' });
  const typed = { base_premium: '', war_srcc_premium: '25', net_premium: '1125' };
  assert.equal(inferredBasePremium(read(typed), values(typed)), '1100.00');
});

test('net is calculated without GST; gross waits for GST and a hand-typed gross stays', () => {
  const property = { code: 'PREMIUM', fields: [{ key: 'base_premium' }, { key: 'tax_amount' }] };
  const def = { sections: [property] };
  const read = (values) => premiumAmounts(def, property, { PREMIUM: { values } }, {});
  assert.deepEqual(premiumTotalsAfterEdit(read({}), read({ base_premium: '1000' })), { net_premium: '1000.00' });
  assert.deepEqual(premiumTotalsAfterEdit(read({ base_premium: '1000' }), read({ base_premium: '1000', tax_amount: '180' })),
    { net_premium: '1000.00', gross_premium: '1180.00' });
  assert.deepEqual(premiumTotalsAfterEdit(read({ base_premium: '1000', tax_amount: '180' }), read({ base_premium: '1000' })),
    { net_premium: '1000.00', gross_premium: '' });
  assert.deepEqual(premiumTotalsAfterEdit(read({ base_premium: '1000' }), read({ base_premium: '' })), { net_premium: '' });
  const only = read({ base_premium: '1000' });
  assert.ok(premiumTotalsMatch(only, { PREMIUM: { values: { net_premium: '1000.00', gross_premium: '' } } }, 'net_premium'));
  assert.ok(!premiumTotalsMatch(only, { PREMIUM: { values: { net_premium: '1000.00', gross_premium: '' } } }, 'gross_premium'));
  assert.ok(!premiumTotalsMatch(only, { PREMIUM: { values: { net_premium: '900' } } }, 'net_premium'));
});

test('base is inferred from net minus add-ons and loading plus discount, only when blank and unsplit', () => {
  const sec = { code: 'PREMIUM', fields: [{ key: 'base_premium' }, { key: 'addon_premium' }, { key: 'loading_amount' }, { key: 'discount_amount' }, { key: 'tax_amount' }] };
  const def = { sections: [sec] };
  const infer = (values) => inferredBasePremium(premiumAmounts(def, sec, { PREMIUM: { values } }, {}), { PREMIUM: { values } });
  assert.equal(infer({ net_premium: '1000', addon_premium: '100', loading_amount: '20', discount_amount: '10' }), '890.00');
  assert.equal(infer({ net_premium: '1000' }), '1000.00');
  assert.equal(infer({ net_premium: '1000', base_premium: '500' }), undefined);
  assert.equal(infer({ net_premium: '', addon_premium: '5' }), undefined);
  assert.equal(infer({ net_premium: '50', addon_premium: '80' }), undefined);
  const split = { code: 'PREMIUM', fields: [{ key: 'base_premium' }, { key: 'od_premium' }] };
  const v = { PREMIUM: { values: { net_premium: '100' } } };
  assert.equal(inferredBasePremium(premiumAmounts({ sections: [split] }, split, v, {}), v), undefined);
});
