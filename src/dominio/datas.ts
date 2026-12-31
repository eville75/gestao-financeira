import type { DataCivil, Mes } from './tipos';

const p2 = (n: number) => String(n).padStart(2, '0');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export const paraDataCivil = (d: Date): DataCivil => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const hoje = (): DataCivil => paraDataCivil(new Date());
export function somarDias(data: DataCivil, n: number): DataCivil {
  const [a, m, d] = data.split('-').map(Number);
  return paraDataCivil(new Date(a, m - 1, d + n));
}
export const mesDe = (data: DataCivil): Mes => data.slice(0, 7);
export function somarMeses(mes: Mes, n: number): Mes {
  const [a, m] = mes.split('-').map(Number);
  const t = a * 12 + m - 1 + n;
  return `${Math.floor(t / 12)}-${p2((t % 12) + 1)}`;
}
/** Existe no calendário e está na faixa aceita pelas regras do banco (anos 2000 a 2099). */
export function dataExiste(v: string): boolean {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(v)) return false;
  const [a, m, d] = v.split('-').map(Number);
  return paraDataCivil(new Date(a, m - 1, d)) === v;
}
export const dataBR = (d: DataCivil) => d.split('-').reverse().join('/');
export const mesPorExtenso = (m: Mes) => `${MESES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;
export const mesCurto = (m: Mes) => {
  const nome = MESES[Number(m.slice(5)) - 1];
  return `${nome[0].toUpperCase()}${nome.slice(1, 3)} ${m.slice(0, 4)}`;
};
export function diaPorExtenso(d: DataCivil, ref = hoje()): string {
  if (d === ref) return 'Hoje';
  if (d === somarDias(ref, -1)) return 'Ontem';
  if (d === somarDias(ref, 1)) return 'Amanhã';
  return `${Number(d.slice(8))} de ${MESES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}`;
}
export function saudacao(h = new Date().getHours()) {
  return h < 5 || h > 17 ? 'Boa noite' : h < 12 ? 'Bom dia' : 'Boa tarde';
}
