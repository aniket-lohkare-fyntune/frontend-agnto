import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultMode, readMode, saveMode } from '../src/features/today/mode.ts';

function memory(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

test('defaultModeUsesIndianHour', () => {
  assert.equal(defaultMode(new Date('2026-11-03T11:29:00Z'), 17), 'plan');
  assert.equal(defaultMode(new Date('2026-11-03T11:30:00Z'), 17), 'recap');
});

test('staleManualChoiceIsIgnored', () => {
  const storage = memory({ 'brocore.dashboard.mode': JSON.stringify({ date: '2026-11-02', mode: 'recap' }) });
  assert.equal(readMode(new Date('2026-11-03T04:30:00Z'), 17, storage), 'plan');
});

test('todaysManualChoiceWins', () => {
  const storage = memory();
  const now = new Date('2026-11-03T04:30:00Z');
  saveMode('recap', now, storage);
  assert.equal(readMode(now, 17, storage), 'recap');
});

test('brokenStorageFallsBackToDefault', () => {
  const storage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const now = new Date('2026-11-03T12:00:00Z');
  assert.equal(readMode(now, 17, storage), defaultMode(now, 17));
  assert.doesNotThrow(() => saveMode('plan', now, storage));
});
