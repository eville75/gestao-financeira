import { expect, it, vi } from 'vitest';
import { tipoDeFalha } from '../../src/servicos/erros';
it('só culpa a internet quando é a internet', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.stubGlobal('navigator', { onLine: true });
  expect(tipoDeFalha({ code: 'failed-precondition' })).toBe('preparando'); expect(tipoDeFalha({ code: 'permission-denied' })).toBe('outra'); expect(tipoDeFalha({ code: 'resource-exhausted' })).toBe('limite'); expect(tipoDeFalha({ code: 'unavailable' })).toBe('internet');
  vi.stubGlobal('navigator', { onLine: false }); expect(tipoDeFalha({ code: 'permission-denied' })).toBe('internet');
});
