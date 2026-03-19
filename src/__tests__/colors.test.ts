import { formatTokens, formatDuration, progressBar } from '../render/colors';

// Strip ANSI
function strip(s: string): string {
  return s.replace(/\x1b\[[0-9;]*m/g, '');
}

describe('formatTokens', () => {
  test('formats thousands', () => {
    expect(formatTokens(37000)).toBe('37k');
  });
  test('formats millions', () => {
    expect(formatTokens(1_500_000)).toBe('1.5M');
  });
  test('formats small numbers', () => {
    expect(formatTokens(500)).toBe('500');
  });
});

describe('formatDuration', () => {
  test('seconds only', () => {
    expect(formatDuration(45)).toBe('45s');
  });
  test('minutes and seconds', () => {
    expect(formatDuration(125)).toBe('2m5s');
  });
  test('hours and minutes', () => {
    expect(formatDuration(3720)).toBe('1h2m');
  });
  test('exact minutes', () => {
    expect(formatDuration(120)).toBe('2m');
  });
});

describe('progressBar', () => {
  test('low usage is green', () => {
    const bar = progressBar(20);
    expect(bar).toContain('\x1b[32m'); // green
  });
  test('medium usage is yellow', () => {
    const bar = progressBar(75);
    expect(bar).toContain('\x1b[33m'); // yellow
  });
  test('high usage is red', () => {
    const bar = progressBar(90);
    expect(bar).toContain('\x1b[31m'); // red
  });
  test('bar width matches', () => {
    const bar = strip(progressBar(50, 10));
    expect(bar.length).toBe(10);
  });
});
