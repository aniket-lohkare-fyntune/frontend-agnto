import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromLocalInput, toLocalInput } from '../src/lib/format.ts';

// Date-time entry is always IST (+05:30, no daylight saving), whatever the device's zone.
test('toLocalInputShowsAnInstantInIst', () => {
  assert.equal(toLocalInput('2026-11-08T04:30:00Z'), '2026-11-08T10:00');
  assert.equal(toLocalInput('2026-12-31T20:00:00Z'), '2027-01-01T01:30');
  assert.equal(toLocalInput(new Date('2026-03-01T18:29:59Z')), '2026-03-01T23:59');
});

test('toLocalInputIsBlankForMissingOrInvalidValues', () => {
  assert.equal(toLocalInput(undefined), '');
  assert.equal(toLocalInput(null), '');
  assert.equal(toLocalInput(''), '');
  assert.equal(toLocalInput('not a date'), '');
});

test('fromLocalInputReadsTheEntryAsIst', () => {
  assert.equal(fromLocalInput('2026-11-08T10:00'), '2026-11-08T04:30:00.000Z');
  assert.equal(fromLocalInput('2027-01-01T01:30'), '2026-12-31T20:00:00.000Z');
  assert.equal(fromLocalInput('2026-11-08T10:00:30'), '2026-11-08T04:30:30.000Z');
});

test('fromLocalInputIsUndefinedForBlankOrInvalidEntries', () => {
  assert.equal(fromLocalInput(''), undefined);
  assert.equal(fromLocalInput(undefined), undefined);
  assert.equal(fromLocalInput('2026-13-45T99:00'), undefined);
});

test('fromLocalInputRejectsDatesAndTimesThatDoNotExist', () => {
  assert.equal(fromLocalInput('2026-02-30T10:00'), undefined);
  assert.equal(fromLocalInput('2026-13-01T10:00'), undefined);
  assert.equal(fromLocalInput('2026-11-08T24:00'), undefined);
  assert.equal(fromLocalInput('2026-11-08T10:60'), undefined);
  assert.equal(fromLocalInput('2026-11-08T10:00:61'), undefined);
  assert.equal(fromLocalInput('2028-02-29T10:00'), '2028-02-29T04:30:00.000Z');
  assert.equal(fromLocalInput('2026-11-08T00:00'), '2026-11-07T18:30:00.000Z');
});

test('theTwoConversionsRoundTrip', () => {
  const iso = '2026-11-08T04:30:00.000Z';
  assert.equal(fromLocalInput(toLocalInput(iso)), iso);
  assert.equal(toLocalInput(fromLocalInput('2026-06-15T23:45')), '2026-06-15T23:45');
});
