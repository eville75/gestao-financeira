import { beforeAll, expect, it, vi } from 'vitest';
let descobrir: typeof import('../../src/estado/instalacao').descobrirAparelho;
beforeAll(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false })); vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('navigator', { userAgent: '', maxTouchPoints: 0 });
  descobrir = (await import('../../src/estado/instalacao')).descobrirAparelho;
});
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', AND = 'Mozilla/5.0 (Linux; Android 16; SM-A556E) AppleWebKit/537.36 (KHTML, like Gecko)';
it('reconhece o aparelho e as páginas abertas dentro de outro aplicativo', () => {
  expect(descobrir(`${IOS} Version/26.0 Mobile/15E148 Safari/604.1`, 5)).toBe('ios'); expect(descobrir(`${IOS} Mobile/15E148 Instagram 400`, 5)).toBe('ios-outro-app');
  expect(descobrir('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15', 5)).toBe('ios'); expect(descobrir('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0)).toBe('computador');
  expect(descobrir(`${AND} Chrome/143.0 Mobile Safari/537.36`, 5)).toBe('android'); expect(descobrir(`${AND.replace('SM-A556E', 'SM-A556E; wv')} Version/4.0 Chrome/143.0 Mobile Safari/537.36`, 5)).toBe('android-outro-app');
});
