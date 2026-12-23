import { createContext, useContext } from 'react';

export type D10Hoje = {
  execucao: {
    id: number;
    status: string;
    dataRef: string;
    iniciadoEm: string;
    concluidoEm: string | null;
    duracaoSegundos: number | null;
    total: number | null;
    itens: number;
    porStatus: {
      pendente: number;
      enviado: number;
      logado: number;
      falha: number;
      semCredencial: number;
      concluido: number;
    };
  } | null;
  ultimaTentativaEm: string | null;
  ultimoEventoEm: string | null;
  acessos: {
    total: number;
    logados: number;
    pendentes: number;
    recusados: number;
    impedidos: number;
    dadosPendentes: number;
    naoTestados: number;
    ultimoTesteEm: string | null;
  };
  geradoEm: string;
};

export type HojeEstado = { dados: D10Hoje | null; erro: string; carregando: boolean };
export type HojeValor = HojeEstado & {
  atualizar: () => Promise<void>;
  /** true quando o canal em tempo real está assinado (fora isso, vale o polling de 15 s). */
  aoVivo: boolean;
};

export const HojeContext = createContext<HojeValor | null>(null);

export function useHoje() {
  const ctx = useContext(HojeContext);
  if (!ctx) throw new Error('useHoje precisa estar dentro de HojeProvider.');
  return ctx;
}
