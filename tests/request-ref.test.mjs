import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitRef, withRef } from '../src/lib/requestRef.ts';

test('withRefAppendsTheReferenceAsItsOwnSentence', () => {
  assert.equal(withRef('Something went wrong. Try again.', '7F3K-21QX'), 'Something went wrong. Try again. Ref 7F3K-21QX');
  assert.equal(withRef('The request conflicts with existing data', '7F3K-21QX'), 'The request conflicts with existing data. Ref 7F3K-21QX');
});

test('withRefIgnoresMissingOrMalformedReferences', () => {
  assert.equal(withRef('Saved?', undefined), 'Saved?');
  assert.equal(withRef('Saved?', 'nope'), 'Saved?');
});

test('splitRefSeparatesTheTail', () => {
  assert.deepEqual(splitRef('Something went wrong. Ref 7F3K-21QX'), { text: 'Something went wrong.', ref: '7F3K-21QX' });
  assert.deepEqual(splitRef('Ref numbers matter'), { text: 'Ref numbers matter' });
});
