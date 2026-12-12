import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compactMoney, currencyAmountText, daysText, percentText } from '../src/lib/format.ts';

// The API omits null fields (non_null inclusion), so a missing ratio arrives as undefined.
test('percentTextShowsDashForMissingRatio', () => {
  assert.equal(percentText(undefined), '—');
  assert.equal(percentText(null), '—');
  assert.equal(percentText(0), '0.0%');
  assert.equal(percentText(66.7), '66.7%');
});

test('daysTextShowsDashForMissingAverage', () => {
  assert.equal(daysText(undefined), '—');
  assert.equal(daysText(null), '—');
  assert.equal(daysText(0), '0.0');
  assert.equal(daysText(66.7), '66.7');
});

test('compactMoneyUsesLakhAndCrore', () => {
  assert.equal(compactMoney(undefined), '—');
  assert.equal(compactMoney(950), '₹950');
  assert.equal(compactMoney(45_200), '₹45.2K');
  assert.equal(compactMoney(1_230_000), '₹12.3 L');
  assert.equal(compactMoney(34_000_000), '₹3.4 Cr');
  assert.equal(compactMoney(-200_000), '−₹2 L');
});

// Travel covers are in the policy's sum insured currency; everything else stays in rupees.
test('currencyAmountTextShowsForeignCodesAndKeepsRupees', () => {
  assert.equal(currencyAmountText('100000', 'USD'), 'USD 100,000');
  assert.equal(currencyAmountText('1500.5', 'EUR'), 'EUR 1,500.50');
  assert.equal(currencyAmountText('1000.00', 'GBP'), 'GBP 1,000');
  assert.equal(currencyAmountText('99.995', 'USD'), 'USD 100');
  assert.equal(currencyAmountText('12.345', 'USD'), 'USD 12.35');
  assert.equal(currencyAmountText('12.344', 'USD'), 'USD 12.34');
  assert.equal(currencyAmountText('250000', 'OTHER'), '250,000 (foreign currency)');
  assert.equal(currencyAmountText('250000', undefined), '₹2,50,000');
  assert.equal(currencyAmountText('250000', 'INR'), '₹2,50,000');
  assert.equal(currencyAmountText(undefined, 'USD'), '—');
});
