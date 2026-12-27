import { describe, it, expect } from 'vitest';
import { formatDateISO } from '../src/utils/date';

describe('formatDateISO', () => {
  it('输出 YYYY/MM/DD 且补零', () => {
    expect(formatDateISO(new Date(Date.UTC(2026, 0, 5)))).toBe('2026/01/05');
    expect(formatDateISO(new Date(Date.UTC(2026, 11, 31)))).toBe('2026/12/31');
  });

  it('按 UTC 取日期，不受构建机时区影响', () => {
    expect(formatDateISO(new Date('2026-01-01T00:00:00Z'))).toBe('2026/01/01');
  });
});
