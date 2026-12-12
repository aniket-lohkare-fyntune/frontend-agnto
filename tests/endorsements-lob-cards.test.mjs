import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

async function load(entry) {
  const out = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
}
const { livesCounts, savedLives, livesText, multipleLocations, locationSection, periodForTrip, workerGroupTitle, NO_LIVES } = await load('src/features/endorsements/lobCards.ts');

test('lives added and deleted give the new counts and their total', () => {
  const r = livesCounts({ employees: '20', dependants: '10' }, { ...NO_LIVES, employeesAdded: '10', dependantsDeleted: '3' });
  assert.equal(r.employees, 30);
  assert.equal(r.dependants, 7);
  assert.equal(r.total, 37);
  assert.deepEqual(r.errors, {});
  assert.deepEqual(r.body, { employeesAdded: 10, employeesDeleted: 0, dependantsAdded: 0, dependantsDeleted: 3 });
});

test('nothing added or deleted sends no lives and keeps the counts', () => {
  const r = livesCounts({ employees: 5, dependants: null }, NO_LIVES);
  assert.equal(r.body, undefined);
  assert.equal(r.employees, 5);
  assert.equal(r.dependants, 0);
  assert.equal(r.total, 5);
});

test('deleting more lives than covered, or a bad number, is an error', () => {
  const r = livesCounts({ employees: '2', dependants: '1' }, { ...NO_LIVES, employeesDeleted: '3', dependantsAdded: '1.5' });
  assert.match(r.errors.employeesDeleted, /more employees than the policy covers \(2\)/);
  assert.match(r.errors.dependantsAdded, /whole number/);
  assert.equal(r.employees, -1);
});

test('saved lines give back the lives typed; a lives line reads as a sentence', () => {
  const lines = [
    { sectionCode: 'EMPLOYEE_SUMMARY', fieldKey: 'employee_count', details: { added: 10, deleted: 2 } },
    { sectionCode: 'EMPLOYEE_SUMMARY', fieldKey: 'total_lives', details: null },
  ];
  assert.deepEqual(savedLives(lines), { employeesAdded: '10', employeesDeleted: '2', dependantsAdded: '', dependantsDeleted: '' });
  // Typed counts saved without numbers: the difference from the policy's counts.
  const typed = [
    { sectionCode: 'EMPLOYEE_SUMMARY', fieldKey: 'employee_count', newValue: '25', details: null },
    { sectionCode: 'EMPLOYEE_SUMMARY', fieldKey: 'dependant_count', newValue: '7' },
  ];
  assert.deepEqual(savedLives(typed, { employees: '20', dependants: '10' }), { employeesAdded: '5', employeesDeleted: '', dependantsAdded: '', dependantsDeleted: '3' });
  assert.equal(livesText({ added: 10, deleted: 2 }, 'employees'), '10 employees added, 2 employees deleted');
  assert.equal(livesText({ added: 0, deleted: 0 }, 'employees'), undefined);
  assert.equal(livesText(undefined, 'employees'), undefined);
});

test('a second location turns a single-location policy into a multiple-location one', () => {
  const single = { POLICY: { values: { number_of_locations: { id: 'SINGLE', text: 'Single location' } } } };
  assert.deepEqual(multipleLocations(single, 2, 'Multiple locations'), { id: 'MULTIPLE', text: 'Multiple locations' });
  assert.equal(multipleLocations(single, 1), undefined);
  assert.equal(multipleLocations({ POLICY: { values: { number_of_locations: { id: 'MULTIPLE' } } } }, 3), undefined);
  assert.equal(multipleLocations({ POLICY: { values: {} } }, 3), undefined);
});

test('property and jeweller\'s block policies have locations; other LOBs do not', () => {
  assert.equal(locationSection('PROPERTY'), 'PROPERTY_LOCATION');
  assert.equal(locationSection('JEWELLERS_BLOCK'), 'PROPERTY_LOCATION');
  assert.equal(locationSection('TRAVEL'), undefined);
  assert.equal(locationSection(undefined), undefined);
});

test('the cover period moves with the trip dates', () => {
  const both = { start: true, end: true };
  const at = (departs, returns, start, end) => ({ TRIP: { values: { trip_departure_on: departs, trip_return_on: returns } }, POLICY: { values: { cover_starts_on: start, cover_ends_on: end } } });
  // A single trip whose cover is its own dates: the period follows the trip either way.
  const aligned = at('2027-01-01', '2027-01-10', '2027-01-01', '2027-01-10');
  assert.deepEqual(periodForTrip(at('2027-01-01', '2027-01-08', '2027-01-01', '2027-01-10'), aligned, both), { coverEndsOn: '2027-01-08' });
  assert.deepEqual(periodForTrip(at('2027-01-01', '2027-01-20', '2027-01-01', '2027-01-10'), aligned, both), { coverEndsOn: '2027-01-20' });
  assert.deepEqual(periodForTrip(at('2027-02-01', '2027-02-10', '2027-01-01', '2027-01-10'), aligned, both), { coverStartsOn: '2027-02-01', coverEndsOn: '2027-02-10' });
  // Already in the form (after a rebuild, or saved): nothing to change.
  assert.deepEqual(periodForTrip(at('2027-02-01', '2027-02-10', '2027-02-01', '2027-02-10'), aligned, both), {});
  // A wider cover moves only when the trip would leave it.
  const wide = at('2027-01-05', '2027-01-10', '2027-01-01', '2027-01-15');
  assert.deepEqual(periodForTrip(at('2027-01-06', '2027-01-12', '2027-01-01', '2027-01-15'), wide, both), {});
  assert.deepEqual(periodForTrip(at('2026-12-30', '2027-01-20', '2027-01-01', '2027-01-15'), wide, both), { coverStartsOn: '2026-12-30', coverEndsOn: '2027-01-20' });
  // A cover date the policy may not endorse is left alone; no trip dates (multi-trip): nothing.
  assert.deepEqual(periodForTrip(at('2027-02-01', '2027-02-10', '2027-01-01', '2027-01-10'), aligned, { start: false, end: true }), { coverEndsOn: '2027-02-10' });
  assert.deepEqual(periodForTrip({ POLICY: { values: { cover_ends_on: '2027-01-10' } } }, aligned, both), {});
});

test('a worker group is named by its category and number of workers', () => {
  assert.equal(workerGroupTitle({ wc_worker_category: { id: 'SKILLED', text: 'Skilled' }, wc_worker_count: '25' }), 'Skilled · 25');
  assert.equal(workerGroupTitle({ wc_worker_category: { id: 'CLERICAL' }, wc_worker_count: 1 }), 'CLERICAL · 1');
  assert.equal(workerGroupTitle({ wc_worker_count: '' }), undefined);
  assert.equal(workerGroupTitle(undefined), undefined);
});
