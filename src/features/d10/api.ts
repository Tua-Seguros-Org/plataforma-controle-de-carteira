import { getSupabaseClient } from '@/lib/supabase/client';

export type D10Resumo = {
  data_ref: string;
  janela_de: string;
  janela_ate: string;
  dias: number;
  contratos_ativos: number;
  candidatos: number;
  total: number;
  gerado_em: string;
};

export type D10Execucao = {
  id: number;
  data_ref: string;
  status: 'pendente' | 'rodando' | 'concluida' | 'erro';
  origem: string;
  iniciado_em: string;
  concluido_em: string | null;
  erro: string | null;
  dias: number;
  janela_de: string | null;
  janela_ate: string | null;
  contratos_ativos: number | null;
  candidatos: number | null;
  total: number | null;
};

export type D10Log = { id: number; em: string; nivel: string; mensagem: string };

export type D10Contrato = {
  contratoId: number;
  cliente: string;
  subestipulante: string;
  operadora: string;
  produto: string;
  policyNumber: string;
  dueDate: string;
  diasRestantes: number;
  acessoId?: string | null;
  loginSituacao?: string | null;
  loginDetalhe?: string | null;
  loginUsuario?: string | null;
  loginPortal?: string | null;
  emitePendente: boolean;
  competencia: number | null;
};

function mensagem(erro: { message?: string; code?: string } | null): string {
  const txt = `${erro?.code ?? ''} ${erro?.message ?? ''}`;
  if (txt.includes('PT403')) return 'Você não tem permissão para os D-10.';
  if (txt.includes('PT401')) return 'Sessão expirada. Entre novamente.';
  if (txt.includes('PT404')) return 'Execução não encontrada.';
  return 'Não foi possível concluir a operação. Tente novamente.';
}

export async function d10Rpc<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabaseClient().rpc('tua_d10', { p_op: op, p_args: args });
  if (error) throw new Error(mensagem(error));
  return data as T;
}

export async function iniciarD10(): Promise<{ execucaoId: number; status: string }> {
  const { data, error, response } = await getSupabaseClient().functions.invoke('tua-d10', { body: { dias: 10 } });
  if (error) {
    const status = response?.status ?? 503;
    if (status === 403) throw new Error('Sem permissão para rodar o D-10.');
    if (status === 401) throw new Error('Sessão expirada. Entre novamente.');
    throw new Error('Não foi possível iniciar o D-10 agora. Tente de novo em instantes.');
  }
  return data as { execucaoId: number; status: string };
}

export type D10LoginStatus = 'pendente' | 'enviado' | 'logado' | 'falha' | 'sem_credencial' | 'concluido';

export type D10LoginEvento = { id: number; em: string; etapa: string; detalhe: string | null; ator: string | null };

export type D10LoginItem = {
  id: number;
  contratoId: number;
  acessoId: string | null;
  status: D10LoginStatus;
  motivo: string | null;
  tentativaId: number | null;
  criadoEm: string;
  atualizadoEm: string;
  cliente: string;
  operadora: string;
  produto: string;
  policyNumber: string;
  dueDate: string | null;
  diasRestantes: number | null;
  portal: string | null;
  usuario: string | null;
  eventos: D10LoginEvento[];
};

export type D10LoginTotais = {
  pendente: number;
  logado: number;
  falha: number;
  concluido: number;
  enviado: number;
  semCredencial: number;
  total: number;
};

export type D10LoginItens = {
  execucaoId: number | null;
  status: string | null;
  dataRef: string | null;
  itens: D10LoginItem[];
  totais: D10LoginTotais;
};

export type D10BuscaItem = {
  tipo: 'contrato' | 'credencial';
  id: string;
  titulo: string;
  subtitulo: string;
  situacao?: string | null;
  tela: 'd10' | 'portais';
  /** Palavra que filtra a tela de destino (apólice do contrato ou cliente da credencial). */
  termo: string;
  rota: string;
};

export type D10Busca = { q: string; total: number; itens: D10BuscaItem[] };

/** Busca global (op busca): contratos do D-10 e credenciais dos portais, sem senha. */
export async function buscarGlobal(termo: string): Promise<D10Busca> {
  return d10Rpc<D10Busca>('busca', { q: termo });
}

/** Itens de login da execução (sem execucao_id: a execução mais recente que tem itens). */
export async function loginItens(execucaoId?: number | null): Promise<D10LoginItens> {
  return d10Rpc<D10LoginItens>('login_itens', execucaoId ? { execucao_id: execucaoId } : {});
}
