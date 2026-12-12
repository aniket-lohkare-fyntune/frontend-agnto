import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesText, compactCount } from '../src/lib/format.ts';
import { currentMonth, isMonth, monthLabel, monthOptions, searchRows, shiftMonth, sortRows, sortValue } from '../src/features/platform/usage/model.ts';

const ocr = (readings, inputTokens, outputTokens) => ({ readings, inputTokens, outputTokens });
const row = (name, tokens, extra = {}) => ({
  tenantId: name, code: name.toLowerCase(), name, storageBytesTotal: 0, unavailable: false,
  usage: { ocr: ocr(1, tokens, 0), emails: { total: 0 }, sms: { total: 0 }, activity: { activeStaff: 0, policies: 0 } }, ...extra,
});

test('compactCountShortensThousandsMillionsBillions', () => {
  assert.equal(compactCount(undefined), '—');
  assert.equal(compactCount(950), '950');
  assert.equal(compactCount(1_234), '1.2K');
  assert.equal(compactCount(1_200_000), '1.2M');
  assert.equal(compactCount(2_000_000_000), '2B');
  assert.equal(compactCount(999), '999');
  assert.equal(compactCount(999.6), '1K');
  assert.equal(compactCount(1_000), '1K');
  assert.equal(compactCount(999_949), '999.9K');
  assert.equal(compactCount(999_950), '1M');
  assert.equal(compactCount(999_950_000), '1B');
});

test('bytesTextUsesBinarySteps', () => {
  assert.equal(bytesText(null), '—');
  assert.equal(bytesText(512), '512 B');
  assert.equal(bytesText(1536), '1.5 KB');
  assert.equal(bytesText(12 * 1024 * 1024), '12 MB');
  assert.equal(bytesText(3.2 * 1024 ** 3), '3.2 GB');
  assert.equal(bytesText(1023), '1023 B');
  assert.equal(bytesText(1024 * 1024 - 1), '1 MB');
  assert.equal(bytesText(1024 * 1024 - 100), '1023.9 KB');
  assert.equal(bytesText(1024 ** 3 - 1), '1 GB');
});

test('monthHelpersCrossYearBoundaries', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-05', -5), '2025-12');
  assert.equal(monthLabel('2026-12'), 'Dec 2026');
  assert.equal(monthLabel('2026-12', true), 'December 2026');
  assert.ok(isMonth('2026-12'));
  assert.ok(!isMonth('2026-13'));
  assert.ok(!isMonth('december'));
});

test('currentMonthFollowsIndiaTime', () => {
  // 18:30 UTC on 31 January is already 1 February in India.
  assert.equal(currentMonth(new Date('2026-01-31T18:29:59Z')), '2026-01');
  assert.equal(currentMonth(new Date('2026-01-31T18:30:00Z')), '2026-02');
});

test('sortRowsPutsUnavailableLastInEitherDirection', () => {
  const rows = [row('B', 5), row('Down', 0, { unavailable: true, usage: undefined }), row('A', 9), row('C', 5)];
  assert.deepEqual(sortRows(rows, 'tokens', 'desc').map((r) => r.name), ['A', 'B', 'C', 'Down']);
  assert.deepEqual(sortRows(rows, 'tokens', 'asc').map((r) => r.name), ['B', 'C', 'A', 'Down']);
});

test('searchRowsMatchesNameOrCode', () => {
  const rows = [row('Lodha Insurance'), row('Acme')];
  assert.deepEqual(searchRows(rows, 'lod').map((r) => r.name), ['Lodha Insurance']);
  assert.deepEqual(searchRows(rows, 'ACME').map((r) => r.name), ['Acme']);
  assert.equal(searchRows(rows, '  ').length, 2);
});

test('monthOptionsListTheLast24MonthsNewestFirstAndKeepAnOlderChosenMonth', () => {
  const options = monthOptions('2026-12');
  assert.equal(options.length, 24);
  assert.deepEqual([options[0].value, options[23].value], ['2026-12', '2025-01']);
  assert.equal(options[0].label, 'December 2026');
  const older = monthOptions('2026-12', '2024-06');
  assert.equal(older.length, 25);
  assert.equal(older[24].value, '2024-06');
  assert.equal(monthOptions('2026-12', '2026-03').length, 24);
});

test('storageSortsOnBytesHeldNowAndStaffColumnsAreSeparate', () => {
  const r = row('A', 1, { storageBytesTotal: 500, staffUsers: 7 });
  r.usage.activity.activeStaff = 3;
  assert.equal(sortValue(r, 'storage'), 500);
  assert.equal(sortValue(r, 'staff'), 3);
  assert.equal(sortValue(r, 'staffUsers'), 7);
});
