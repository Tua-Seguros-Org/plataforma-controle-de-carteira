import { SITUACOES } from './api';
import type { StatusTone } from '@/components/tua';

/** Situações que pedem correção da credencial e novo teste. */
export const PENDENTES = new Set(['recusado', 'impedido', 'inconclusivo', 'dados_pendentes', 'erro']);

/** Tom do selo de login: mesmo significado, mesma cor. */
export const TOM_LOGIN: Record<string, StatusTone> = {
  logado: 'ok',
  recusado: 'bad',
  impedido: 'warn',
  inconclusivo: 'info',
  dados_pendentes: 'warn',
  erro: 'bad',
  nao_testado: 'neutral',
};

export function rotuloSituacao(id: string) {
  return SITUACOES.find((s) => s.id === id)?.label ?? id;
}
