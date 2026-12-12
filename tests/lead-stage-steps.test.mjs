import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leadStageSteps } from '../src/ui/stageSteps.ts';

const PATH = ['OPEN', 'CONTACTED', 'QUOTED', 'PROPOSAL', 'WON'];
const statuses = (r) => r.steps.map((s) => `${s.stage}:${s.status}`);

test('aNewLeadTakenStraightToAProposalSkipsContactedAndQuoted', () => {
  const r = leadStageSteps(PATH, 'PROPOSAL', null, ['OPEN', 'PROPOSAL']);
  assert.deepEqual(statuses(r), ['OPEN:done', 'CONTACTED:skipped', 'QUOTED:skipped', 'PROPOSAL:done', 'WON:todo']);
  assert.equal(r.current, 3);
});

test('stagesTheLeadReachedAreDone', () => {
  const r = leadStageSteps(PATH, 'PROPOSAL', null, ['OPEN', 'CONTACTED', 'PROPOSAL']);
  assert.deepEqual(statuses(r), ['OPEN:done', 'CONTACTED:done', 'QUOTED:skipped', 'PROPOSAL:done', 'WON:todo']);
});

test('withoutReachedStagesEveryStageUpToTheCurrentOneIsDone', () => {
  const r = leadStageSteps(PATH, 'QUOTED');
  assert.deepEqual(statuses(r), ['OPEN:done', 'CONTACTED:done', 'QUOTED:done', 'PROPOSAL:todo', 'WON:todo']);
});

test('aLostLeadEndsAtTheStageItReachedThenLost', () => {
  const r = leadStageSteps(PATH, 'LOST', 'QUOTED', ['OPEN', 'QUOTED']);
  assert.deepEqual(statuses(r), ['OPEN:done', 'CONTACTED:skipped', 'QUOTED:done', 'LOST:failed']);
  assert.equal(r.current, 3);
});
