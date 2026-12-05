import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, toCsv, validateAnswers } from '../src/survey/logic.js';

const goodPublic = {
  p_encountered: 'yes',
  p_knew_contact: 'no',
  p_would_use: 'yes',
  p_action: ['ngo', 'vet'],
  p_wait: 'gt3h',
};

test('accepts a valid public response and drops unknown keys', () => {
  const { clean, errors } = validateAnswers('public', { ...goodPublic, hacked: 'x' });
  assert.deepEqual(errors, []);
  assert.equal(clean.hacked, undefined);
  assert.deepEqual(clean.p_action, ['ngo', 'vet']);
});

test('rejects missing required answers', () => {
  const { errors } = validateAnswers('public', { p_encountered: 'yes' });
  assert.ok(errors.length >= 2);
});

test('rejects an option that does not exist', () => {
  const { errors } = validateAnswers('public', { ...goodPublic, p_wait: 'forever' });
  assert.equal(errors.length, 1);
});

test('questions are scoped to their group', () => {
  const { clean } = validateAnswers('vet', {
    v_cases_year: 12, v_species: ['bird'], v_would_join: 'yes', p_encountered: 'yes',
  });
  assert.equal(clean.p_encountered, undefined);
  assert.equal(clean.v_cases_year, 12);
});

test('numbers are range-checked', () => {
  const { errors } = validateAnswers('vet', { v_cases_year: -4, v_species: ['bird'], v_would_join: 'yes' });
  assert.equal(errors.length, 1);
});

test('summarize counts single and multi answers with percentages', () => {
  const rows = [
    { group: 'public', answers: { p_encountered: 'yes', p_would_use: 'yes', p_action: ['ngo', 'vet'] } },
    { group: 'public', answers: { p_encountered: 'yes', p_would_use: 'no', p_action: ['ngo'] } },
    { group: 'public', answers: { p_encountered: 'no', p_would_use: 'yes' } },
    { group: 'vet', answers: { v_cases_year: 10 } },
    { group: 'vet', answers: { v_cases_year: 30 } },
  ];
  const s = summarize(rows);
  assert.equal(s.total, 5);
  assert.deepEqual(s.byGroup, { public: 3, vet: 2, rescuer: 0 });

  const use = s.questions.find((q) => q.id === 'p_would_use');
  assert.equal(use.n, 3);
  assert.equal(use.options.find((o) => o.id === 'yes').count, 2);
  assert.equal(use.options.find((o) => o.id === 'yes').percent, 66.7);

  const action = s.questions.find((q) => q.id === 'p_action');
  assert.equal(action.n, 2); // only two people answered this question
  assert.equal(action.options.find((o) => o.id === 'ngo').percent, 100);

  const cases = s.questions.find((q) => q.id === 'v_cases_year');
  assert.equal(cases.mean, 20);
  assert.equal(cases.median, 20);
  assert.equal(cases.total, 40);
});

test('summarize handles zero responses without dividing by zero', () => {
  const s = summarize([]);
  assert.equal(s.total, 0);
  assert.ok(s.questions.every((q) => q.options ? q.options.every((o) => o.percent === 0) : q.mean === null));
});

test('CSV escapes quotes/commas and neutralises spreadsheet formulas', () => {
  const csv = toCsv([
    { _id: 'a1', createdAt: new Date('2026-11-01T00:00:00Z'), group: 'public', area: 'Tumakuru, Ward 4',
      mode: 'in_person', collectedBy: 'X', answers: { comments: '=HYPERLINK("http://evil")', p_action: ['ngo', 'vet'] } },
  ]);
  const [header, row] = csv.split('\r\n');
  assert.ok(header.startsWith('id,date,group,area,mode,collected_by'));
  assert.ok(row.includes('"Tumakuru, Ward 4"'));
  assert.ok(row.includes(`"'=HYPERLINK(""http://evil"")"`));
  assert.ok(row.includes('ngo; vet'));
});
