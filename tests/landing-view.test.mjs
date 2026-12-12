import assert from 'node:assert/strict';
import { test } from 'node:test';
import { landingView } from '../src/lib/landingView.ts';
import { handlerLabel, LANDING_FALLBACKS } from '../src/features/claims/labels.ts';

test('a queue opens on My cases when it holds something', () => {
  const counts = [{ value: 'MINE', count: 2 }, { value: 'TEAM', count: 5 }, { value: 'ALL', count: 580 }];
  assert.equal(landingView('MINE', counts, LANDING_FALLBACKS), 'MINE');
});

test('an empty My cases falls to the first non-empty of Team, Unassigned, All', () => {
  assert.equal(landingView('MINE', [{ value: 'MINE', count: 0 }, { value: 'TEAM', count: 3 }, { value: 'UNASSIGNED', count: 1 }, { value: 'ALL', count: 9 }], LANDING_FALLBACKS), 'TEAM');
  assert.equal(landingView('MINE', [{ value: 'MINE', count: 0 }, { value: 'UNASSIGNED', count: 1 }, { value: 'ALL', count: 9 }], LANDING_FALLBACKS), 'UNASSIGNED');
  // Team isn't offered (no team scope): it isn't in the counts, so it is skipped.
  assert.equal(landingView('MINE', [{ value: 'MINE', count: 0 }, { value: 'UNASSIGNED', count: 0 }, { value: 'ALL', count: 580 }], LANDING_FALLBACKS), 'ALL');
});

test('when everything is empty, or the counts failed, the usual tab stays', () => {
  assert.equal(landingView('MINE', [{ value: 'MINE', count: 0 }, { value: 'ALL', count: 0 }], LANDING_FALLBACKS), 'MINE');
  assert.equal(landingView('mine', [], ['unassigned', 'all']), 'mine');
});

test('endorsements fall from Mine to Unassigned, then All', () => {
  assert.equal(landingView('mine', [{ value: 'mine', count: 0 }, { value: 'unassigned', count: 0 }, { value: 'all', count: 4 }], ['unassigned', 'all']), 'all');
});

test('only a live claim without a handler reads Unassigned', () => {
  assert.equal(handlerLabel({ handlerName: 'Asha', entryMode: 'HISTORICAL' }), 'Asha');
  assert.equal(handlerLabel({ entryMode: 'LIVE' }), 'Unassigned');
  assert.equal(handlerLabel({ entryMode: 'HISTORICAL' }), 'No handler');
});

test('only a bare URL may land elsewhere: a tab, search or filter keeps the usual tab', async () => {
  const { mayLand } = await import('../src/lib/landingView.ts');
  assert.equal(mayLand(new URLSearchParams('')), true);
  for (const q of ['view=MINE', 'status=SETTLED', 'q=asha', 'chip=URGENT', 'tab=mine', 'lob=PRIVATE_CAR', 'page=1']) assert.equal(mayLand(new URLSearchParams(q)), false, q);
});
