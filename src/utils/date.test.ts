import { addDays, addMonths, daysLeftInMonth, formatDay, monthElapsed, formatMonth, monthOf, monthRange, nextOccurrence, shiftMonth, todayISO } from './date';

describe('dates', () => {
  it('todayISO uses the local calendar', () => {
    expect(todayISO(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it.each([
    ['2026-10-03', 1, '2026-10-04'],
    ['2026-10-31', 1, '2026-11-01'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2028-03-01', -1, '2028-02-29'],
    ['2026-03-29', 1, '2026-03-30'],
  ])('addDays(%s, %i) = %s', (iso, n, expected) => {
    expect(addDays(iso, n)).toBe(expected);
  });

  it('formatDay', () => {
    const today = '2026-10-03';
    expect(formatDay('2026-10-03', today)).toBe('Today');
    expect(formatDay('2026-10-02', today)).toBe('Yesterday');
    expect(formatDay('2026-10-04', today)).toBe('Tomorrow');
    expect(formatDay('2026-09-26', today)).toBe('Sat, 26 Sep 2026');
  });
});

describe('months', () => {
  it.each([
    ['2026-10', 1, '2026-11'],
    ['2026-12', 1, '2027-01'],
    ['2026-01', -1, '2025-12'],
    ['2026-10', -22, '2024-12'],
  ])('addMonths(%s, %i) = %s', (m, n, expected) => {
    expect(addMonths(m, n)).toBe(expected);
  });

  it.each([
    ['2026-10', '2026-10-31'],
    ['2026-02', '2026-02-28'],
    ['2028-02', '2028-02-29'],
    ['2026-04', '2026-04-30'],
  ])('monthRange(%s) ends %s', (m, end) => {
    expect(monthRange(m)).toEqual({ start: `${m}-01`, end });
  });

  it('formats and extracts', () => {
    expect(formatMonth('2026-10')).toBe('Oct 2026');
    expect(monthOf('2026-10-03')).toBe('2026-10');
  });
});

describe('nextOccurrence', () => {
  it.each([
    ['2026-10-03', 'daily', 3, '2026-10-04'],
    ['2026-12-31', 'daily', 31, '2027-01-01'],
    ['2026-10-03', 'weekly', 3, '2026-10-10'],
    ['2026-10-15', 'monthly', 15, '2026-11-15'],
    ['2026-12-15', 'monthly', 15, '2027-01-15'],
    ['2026-01-31', 'monthly', 31, '2026-02-28'],
    ['2026-02-28', 'monthly', 31, '2026-03-31'],
    ['2028-01-31', 'monthly', 31, '2028-02-29'],
    ['2028-02-29', 'yearly', 29, '2029-02-28'],
    ['2029-02-28', 'yearly', 29, '2030-02-28'],
    ['2026-10-03', 'yearly', 3, '2027-10-03'],
  ] as const)('after %s (%s, anchor %i) comes %s', (iso, frequency, anchor, expected) => {
    expect(nextOccurrence(iso, frequency, anchor)).toBe(expected);
  });
});

describe('Bangla dates', () => {
  it('formats days and months with Bangla names and digits', () => {
    expect(formatDay('2026-10-03', '2026-10-03', 'bn')).toBe('আজ');
    expect(formatDay('2026-10-02', '2026-10-03', 'bn')).toBe('গতকাল');
    expect(formatDay('2026-09-26', '2026-10-03', 'bn')).toBe('শনি, ২৬ সেপ্টে ২০২৬');
    expect(formatMonth('2026-10', 'bn')).toBe('অক্টো ২০২৬');
  });

  it('daysLeftInMonth counts today and stops at the month end', () => {
    expect(daysLeftInMonth('2026-10', '2026-10-31')).toBe(1);
    expect(daysLeftInMonth('2026-10', '2026-10-01')).toBe(31);
    expect(daysLeftInMonth('2026-11', '2026-10-31')).toBe(30);
    expect(daysLeftInMonth('2026-09', '2026-10-31')).toBe(0);
    expect(daysLeftInMonth('2028-02', '2028-02-10')).toBe(20);
  });
});

it('monthElapsed is the share of the current month done, null for other months', () => {
  expect(monthElapsed('2026-10', '2026-10-31')).toBe(1);
  expect(monthElapsed('2026-02', '2026-02-14')).toBe(0.5);
  expect(monthElapsed('2026-09', '2026-10-01')).toBeNull();
});

it.each([
  ['2026-03-31', -1, '2026-02-28'],
  ['2026-01-15', -1, '2025-12-15'],
  ['2026-12-31', 1, '2027-01-31'],
])('shiftMonth(%s, %i) = %s', (iso, n, expected) => {
  expect(shiftMonth(iso, n)).toBe(expected);
});
