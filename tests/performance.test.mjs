import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  comparisonText, delta, periodLabel, periodStart, pointsDelta, rangeText, readState, shortLabel, stepPeriod, writeState,
} from '../src/features/performance/grain.ts';
import { assignSlots, foldForChart, foldTop, OTHER } from '../src/features/performance/seriesColors.ts';

test('periodStartMatchesTheServerGrains', () => {
  assert.equal(periodStart('WEEK', '2026-11-07'), '2026-11-02');
  assert.equal(periodStart('WEEK', '2026-11-02'), '2026-11-02');
  assert.equal(periodStart('MONTH', '2026-11-07'), '2026-11-01');
  assert.equal(periodStart('QUARTER', '2026-11-07'), '2026-10-01');
  assert.equal(periodStart('QUARTER', '2026-03-31'), '2026-01-01');
  assert.equal(periodStart('QUARTER', '2026-04-01'), '2026-04-01');
  assert.equal(periodStart('YEAR', '2026-11-07'), '2026-01-01');
  assert.equal(periodStart('FY', '2026-03-31'), '2025-04-01');
  assert.equal(periodStart('FY', '2026-04-01'), '2026-04-01');
});

test('stepPeriodMovesWholePeriods', () => {
  assert.equal(stepPeriod('MONTH', '2026-01-01', -1), '2025-12-01');
  assert.equal(stepPeriod('WEEK', '2026-11-02', -1), '2026-10-26');
  assert.equal(stepPeriod('QUARTER', '2026-10-01', 1), '2027-01-01');
  assert.equal(stepPeriod('FY', '2026-04-01', -1), '2025-04-01');
});

test('labelsNameFinancialPeriods', () => {
  assert.equal(periodLabel('QUARTER', '2026-10-01'), 'Q3 FY 2026-27');
  assert.equal(periodLabel('QUARTER', '2027-01-01'), 'Q4 FY 2026-27');
  assert.equal(periodLabel('FY', '2026-04-01'), 'FY 2026-27');
  assert.equal(periodLabel('WEEK', '2026-11-02'), 'Week of 2 Nov 2026');
  assert.equal(shortLabel('FY', '2026-04-01'), 'FY27');
  assert.equal(shortLabel('QUARTER', '2026-04-01'), 'Q1 FY27');
  assert.equal(shortLabel('MONTH', '2026-11-01'), 'Nov');
  assert.equal(shortLabel('MONTH', '2027-01-01'), 'Jan 27');
});

test('comparisonTextSaysLikeForLikeForTheCurrentPeriod', () => {
  const base = { grain: 'MONTH', from: '2026-11-01', to: '2026-11-07' };
  assert.equal(comparisonText({ ...base, toDate: true, comparisonFrom: '2026-10-01', comparisonTo: '2026-10-07' }), 'vs 1–7 Oct');
  assert.equal(comparisonText({ ...base, toDate: false, comparisonFrom: '2026-10-01', comparisonTo: '2026-10-31' }), 'vs Oct 2026');
  assert.equal(rangeText('2026-09-28', '2026-10-04'), '28 Sep – 4 Oct');
  assert.equal(rangeText('2025-04-01', '2026-03-31'), '1 Apr 2025 – 31 Mar 2026');
});

test('deltaHandlesNothingBefore', () => {
  assert.deepEqual(delta(12, 10), { direction: 'up', pct: 20 });
  assert.deepEqual(delta(5, 10), { direction: 'down', pct: 50 });
  assert.deepEqual(delta(0, 0), { direction: 'flat', pct: 0 });
  assert.deepEqual(delta(3, 0), { direction: 'new' });
  assert.equal(pointsDelta(0.42, 0.4), 2);
  assert.equal(pointsDelta(undefined, 0.4), undefined);
});

test('stateRoundTripsAndDropsJunk', () => {
  const s = readState(new URLSearchParams('grain=FY&at=2026-07-15&group=MOTOR&rankBy=CONVERSION'));
  assert.equal(s.grain, 'FY');
  assert.equal(s.at, '2026-04-01');
  assert.deepEqual(writeState(s), { grain: 'FY', at: '2026-04-01', group: 'MOTOR', rankBy: 'CONVERSION' });
  const junk = readState(new URLSearchParams('grain=DAY&at=yesterday&rankBy=SPEED&group=MOTOR&lob=HEALTH'));
  assert.equal(junk.grain, 'MONTH');
  assert.equal(junk.at, undefined);
  assert.equal(junk.rankBy, 'PREMIUM');
  // A LOB wins over a group: the server refuses both.
  assert.equal(junk.group, undefined);
  assert.equal(junk.lob, 'HEALTH');
  assert.deepEqual(writeState(readState(new URLSearchParams(''))), {});
  assert.equal(readState(new URLSearchParams('view=bogus')).view, 'PERIOD');
  assert.deepEqual(writeState(readState(new URLSearchParams('view=portfolio&grain=WEEK'))), { view: 'portfolio', grain: 'WEEK' });
});

test('slotsFollowTheBookNotTheChart', () => {
  const slots = assignSlots(['MOTOR', 'HEALTH', 'LIFE'], ['TRAVEL', 'HEALTH']);
  assert.equal(slots.get('MOTOR'), 0);
  assert.equal(slots.get('HEALTH'), 1);
  assert.equal(slots.get('TRAVEL'), 3);
  assert.equal(slots.get(OTHER), -1);
  const many = assignSlots(['A', 'B', 'C', 'D', 'E', 'F', 'G'], []);
  assert.equal(many.get('F'), 5);
  assert.equal(many.get('G'), -1);
});

test('foldTopNeverFoldsASingleItem', () => {
  const sum = (rest) => ({ key: OTHER, n: rest.reduce((t, r) => t + r.n, 0) });
  const items = [9, 8, 7, 6, 5, 4, 3, 2].map((n, i) => ({ key: `K${i}`, n }));
  const folded = foldTop(items, 5, sum);
  assert.equal(folded.length, 6);
  assert.deepEqual(folded[5], { key: OTHER, n: 9 });
  assert.equal(foldTop(items.slice(0, 6), 5, sum).length, 6);
});

test('foldForChartSendsUncolouredSegmentsToOther', () => {
  const slots = assignSlots(['A', 'B', 'C', 'D', 'E', 'F'], ['G']);
  const items = ['G', 'A', 'B', OTHER].map((key) => ({ key, n: 1 }));
  const folded = foldForChart(items, 4, (i) => i.key, slots, (rest) => ({ key: OTHER, n: rest.length }));
  assert.deepEqual(folded.map((i) => i.key), ['A', 'B', OTHER]);
  assert.equal(folded[2].n, 2);
});
