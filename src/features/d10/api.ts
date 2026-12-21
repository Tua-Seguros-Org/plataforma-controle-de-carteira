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
