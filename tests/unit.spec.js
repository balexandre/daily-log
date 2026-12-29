// Plain-logic tests: the date helpers (js/store.js) and the pattern finder (js/patterns.js).
// The files are browser scripts, so they're loaded into a sandbox rather than imported.

process.env.TZ = 'Europe/Lisbon';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, expect } = require('@playwright/test');

const sandbox = vm.createContext({});
for (const file of ['js/store.js', 'js/patterns.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), sandbox, { filename: file });
}
const { Dates, Patterns } = vm.runInContext('({ Dates, Patterns })', sandbox);

test.describe('Dates', () => {
  test('key is the local calendar day', () => {
    expect(Dates.key(new Date(2026, 2, 10, 23, 59))).toBe('2026-03-10');
    expect(Dates.key(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });

  test('parse and key round-trip', () => {
    for (const key of ['2026-03-10', '2026-12-31', '2028-02-29']) expect(Dates.key(Dates.parse(key))).toBe(key);
  });

  test('addDays crosses months, years and the clock change', () => {
    expect(Dates.addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(Dates.addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(Dates.addDays('2026-03-01', -1)).toBe('2026-02-28');
    // Clocks go forward in Lisbon on 29 March 2026 and back on 25 October.
    expect(Dates.addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(Dates.addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(Dates.addDays('2026-10-25', 1)).toBe('2026-10-26');
  });

  test('range includes both ends', () => {
    expect(Dates.range('2026-03-28', '2026-03-31')).toEqual(['2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31']);
    expect(Dates.range('2026-03-10', '2026-03-10')).toEqual(['2026-03-10']);
    expect(Dates.range('2026-03-11', '2026-03-10')).toEqual([]);
  });

  test('month has every day of the month', () => {
    expect(Dates.month(2026, 1)).toHaveLength(28);
    expect(Dates.month(2028, 1)).toHaveLength(29);
    expect(Dates.month(2026, 11).at(-1)).toBe('2026-12-31');
  });

  test('at and hhmm agree on the local time', () => {
    const at = Dates.at('2026-03-10', '23:30');
    expect(Dates.key(at)).toBe('2026-03-10');
    expect(Dates.hhmm(at)).toBe('23:30');
  });
});

test.describe('Patterns', () => {
  const headache = { id: 'h', name: 'Headache' };
  const from = '2026-02-01';
  const to = '2026-02-20';
  const keys = Dates.range(from, to);

  // Headache on every fourth day, always after a short night; good nights otherwise.
  function shortSleepMonth() {
    const days = keys.map((day, i) => ({ day, sleep_hours: i % 4 === 0 ? 5.5 : 8 }));
    const entries = keys
      .filter((_, i) => i % 4 === 0)
      .map((day) => ({ day, kind: 'symptom', symptom_id: 'h', at: Dates.at(day, '14:00').toISOString(), details: {} }));
    return { days, entries };
  }

  test('finds a trigger that comes before the symptom', () => {
    const { days, entries } = shortSleepMonth();
    const result = Patterns.find({ symptoms: [headache], habits: [], entries, days, marks: [], from, to });

    expect(result.loggedDays).toBe(20);
    expect(result.findings[0]).toMatchObject({ id: 'h-short-sleep', title: 'Headache after short sleep', strength: 'Strong' });
    expect(result.findings[0].text).toBe('5 of 5 headache days followed a night under 6.5 h, compared with 0 of 15 other days.');
  });

  test('only counts what happened before the symptom started', () => {
    const { days, entries } = shortSleepMonth();
    // Dairy on headache days, but only after the headache began: not a trigger.
    const meals = entries.map((e) => ({ day: e.day, kind: 'meal', at: Dates.at(e.day, '19:00').toISOString(), details: { tags: ['Dairy'] } }));
    const result = Patterns.find({ symptoms: [headache], habits: [], entries: [...entries, ...meals], days, marks: [], from, to });

    expect(result.findings.map((f) => f.id)).not.toContain('h-tag-Dairy');
  });

  test('waits for enough days before comparing', () => {
    const { days, entries } = shortSleepMonth();
    const result = Patterns.find({ symptoms: [headache], habits: [], entries, days: days.slice(0, 10), marks: [], from, to: '2026-02-10' });

    expect(result.findings).toEqual([]);
    expect(result.waiting).toEqual([{ name: 'Headache', days: 3 }]);
  });

  test('tally skips days that have no answer', () => {
    const answers = { a: true, b: false, c: null, d: undefined, e: true };
    expect(Patterns.tally(Object.keys(answers), (key) => answers[key])).toEqual({ yes: 2, known: 3 });
  });
});
