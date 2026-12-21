import { getSupabaseClient } from '@/lib/supabase/client';

export type PortalUrl = {
  id: string;
  nome: string;
  operadora: string;
  url: string;
  situacaoScript: string;
  observacao: string;
  acessos: number;
  logados: number;
};

export type Acesso = {
  id: string;
  urlId: string | null;
  cliente: string;
  url: string;
  codigoEmpresa: string;
  usuario: string;
  senha: string;
  ativo: boolean;
  situacaoLogin: string;
  detalheLogin: string;
  testadoEm: string | null;
  testePedidoEm: string | null;
  origemAba: string | null;
  origemLinha: number | null;
  versao: number;
  atualizadoEm: string;
};

export type HistoricoItem = {
  em: string;
  origem: string;
  acao: string;
  campos: string[];
  detalhe: string;
  ator: string | null;
};

export const SITUACOES = [
  { id: 'nao_testado', label: 'Não testado' },
  { id: 'logado', label: 'Login confirmado' },
  { id: 'recusado', label: 'Credencial desatualizada' },
  { id: 'impedido', label: 'Bloqueado pelo portal' },
  { id: 'inconclusivo', label: 'Sem confirmação' },
  { id: 'dados_pendentes', label: 'Faltam dados' },
  { id: 'erro', label: 'Erro na verificação' },
] as const;

const messages: Record<number, string> = {
  400: 'Confira os dados informados.',
  401: 'Entre novamente para continuar.',
  403: 'Você não tem permissão para acessos aos portais.',
  404: 'Registro não encontrado.',
  409: 'O acesso mudou. Recarregue antes de salvar.',
  413: 'A solicitação excede o limite de tamanho.',
  422: 'Revise os dados informados.',
  429: 'Já existe um teste pedido para este acesso. Aguarde alguns minutos.',
};

export async function portaisCall<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error, response } = await getSupabaseClient().functions.invoke('tua-acessos', {
    body: { op, args },
  });
  if (error) {
    const status = response?.status ?? 503;
    if (status === 401 || status === 403) window.dispatchEvent(new Event('tua-access-recheck'));
    throw new Error(messages[status] ?? 'Não foi possível concluir a operação. Tente novamente.');
  }
  if (!data || !Object.prototype.hasOwnProperty.call(data, 'data')) {
    throw new Error('Resposta inválida do servidor.');
  }
  return data.data as T;
}
