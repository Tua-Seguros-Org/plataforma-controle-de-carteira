import { useCallback, useEffect, useState } from 'react';
import { portaisCall, type Acesso, type HistoricoItem } from './api';
import { PENDENTES, TOM_LOGIN, rotuloSituacao } from './loginStatus';
import {
  ConfirmDialog,
  ErrorState,
  Field,
  Inspector,
  StatusBadge,
  Timeline,
  avisarErro,
  avisarFeito,
  type StatusTone,
  type TimelineEntry,
} from '@/components/tua';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';

const ACAO_LABEL: Record<string, string> = {
  editar: 'Acesso editado',
  criar: 'Acesso criado',
  pedir_teste: 'Teste de login pedido',
  resultado_login: 'Resultado do login',
  importar: 'Importado da planilha',
};

function dataHora(valor: string | null) {
  if (!valor) return '—';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return '—';
  return data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function tomHistorico(h: HistoricoItem): StatusTone {
  if (h.acao !== 'resultado_login') return 'info';
  const resultado = (h.detalhe || '').split(':')[0]?.trim();
  if (resultado === 'logado') return 'ok';
  if (resultado === 'recusado' || resultado === 'erro') return 'bad';
  if (resultado === 'impedido' || resultado === 'dados_pendentes' || resultado === 'inconclusivo') return 'warn';
  return 'info';
}

function entradasHistorico(itens: HistoricoItem[]): TimelineEntry[] {
  return [...itens].reverse().map((h, i) => {
    const campos = h.campos?.length ? `Campos: ${h.campos.join(', ')}` : '';
    const detalhe = [campos, h.detalhe].filter(Boolean).join(' · ');
    return {
      key: `${h.em}-${h.acao}-${i}`,
      em: h.em,
      label: ACAO_LABEL[h.acao] ?? h.acao,
      detail: detalhe || undefined,
      meta: `origem ${h.origem}`,
      tone: tomHistorico(h),
    };
  });
}

type Rascunho = {
  cliente: string;
  url: string;
  codigoEmpresa: string;
  usuario: string;
  senha: string;
  ativo: boolean;
};

function rascunhoDe(a: Acesso): Rascunho {
  return {
    cliente: a.cliente,
    url: a.url,
    codigoEmpresa: a.codigoEmpresa,
    usuario: a.usuario,
    senha: a.senha,
    ativo: a.ativo,
  };
}

type Props = {
  acesso: Acesso | null;
  portalNome?: string;
  onClose: () => void;
  /** Avisa a lista para recarregar depois de salvar/testar. */
  onChanged: (novo?: Acesso) => void;
};

/**
 * Inspector de uma credencial de portal (linha da tabela de Acessos aos portais):
 * dados, linha do tempo do histórico e as ações de editar, pedir teste e
 * "Corrigir e re-testar" (salva e reenvia o teste; confirma quando o campo mudou).
 */
export function AcessoInspector({ acesso, portalNome, onClose, onChanged }: Props) {
  const [base, setBase] = useState<Acesso | null>(null);
  const [form, setForm] = useState<Rascunho | null>(null);
  const [historico, setHistorico] = useState<HistoricoItem[] | null>(null);
  const [histErro, setHistErro] = useState('');
  const [histCarregando, setHistCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const acessoId = acesso?.id ?? null;
  const versao = acesso?.versao ?? null;

  const carregarHistorico = useCallback(async (id: string) => {
    setHistCarregando(true);
    setHistErro('');
    try {
      const itens = await portaisCall<HistoricoItem[]>('acessos.historico', { id });
      setHistorico(itens);
    } catch (e) {
      setHistErro(e instanceof Error ? e.message : 'Não foi possível carregar o histórico.');
    } finally {
      setHistCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!acesso) {
      setBase(null);
      setForm(null);
      setHistorico(null);
      setErro('');
      setConfirmar(false);
      return;
    }
    setBase(acesso);
    setForm(rascunhoDe(acesso));
    setErro('');
    setConfirmar(false);
    setHistorico(null);
    void carregarHistorico(acesso.id);
    // Recomeça quando o acesso aberto muda (id/versão) ou volta do salvamento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acessoId, versao, carregarHistorico]);

  const pendente = Boolean(base && PENDENTES.has(base.situacaoLogin));
  const mudouCredencial = Boolean(
    base && form && (form.usuario !== base.usuario || form.senha !== base.senha || form.codigoEmpresa !== base.codigoEmpresa),
  );
  const mudouAlgo = Boolean(
    base &&
      form &&
      (form.cliente !== base.cliente ||
        form.url !== base.url ||
        form.codigoEmpresa !== base.codigoEmpresa ||
        form.usuario !== base.usuario ||
        form.senha !== base.senha ||
        form.ativo !== base.ativo),
  );

  async function salvarEReTestar() {
    if (!base || !form) return;
    setOcupado(true);
    setErro('');
    try {
      let atual = base;
      if (mudouAlgo) {
        atual = await portaisCall<Acesso>('acessos.salvar', {
          id: base.id,
          versao: base.versao,
          cliente: form.cliente,
          url: form.url,
          codigoEmpresa: form.codigoEmpresa,
          usuario: form.usuario,
          senha: form.senha,
          ativo: form.ativo,
        });
      }
      if (pendente || mudouCredencial) {
        atual = await portaisCall<Acesso>('acessos.testar', { id: atual.id });
        avisarFeito('Credencial salva e teste reenviado.', 'O resultado volta no status do acesso e nos Logs.');
      } else {
        avisarFeito('Acesso salvo.', 'Se a senha ou o usuário mudou, o próximo login valida a credencial.');
      }
      setBase(atual);
      setForm(rascunhoDe(atual));
      onChanged(atual);
      void carregarHistorico(atual.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Não foi possível concluir a ação.';
      setErro(msg);
      avisarErro('Não foi possível concluir a ação.', e);
    } finally {
      setOcupado(false);
      setConfirmar(false);
    }
  }

  function solicitarSalvar() {
    if (pendente && mudouCredencial) setConfirmar(true);
    else void salvarEReTestar();
  }

  async function pedirTeste() {
    if (!base) return;
    setOcupado(true);
    setErro('');
    try {
      const atual = await portaisCall<Acesso>('acessos.testar', { id: base.id });
      setBase(atual);
      setForm(rascunhoDe(atual));
      avisarFeito(`Teste solicitado para ${base.cliente || base.usuario || 'o acesso'}.`);
      onChanged(atual);
      void carregarHistorico(atual.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Não foi possível pedir o teste.';
      setErro(msg);
      avisarErro('Não foi possível pedir o teste.', e);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Inspector
        open={Boolean(acesso)}
        onOpenChange={(aberto) => {
          if (!aberto) onClose();
        }}
        title={acesso?.cliente || 'Acesso sem cliente'}
        description={
          acesso
            ? [portalNome || acesso.urlId || 'sem portal', acesso.usuario].filter(Boolean).join(' · ')
            : ''
        }
      >
        {acesso && base && form && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={TOM_LOGIN[base.situacaoLogin] ?? 'neutral'} dot className="max-w-full whitespace-normal text-left">
                {rotuloSituacao(base.situacaoLogin)}
              </StatusBadge>
              {!base.ativo && <StatusBadge tone="neutral">inativo</StatusBadge>}
              <span className="text-xs text-muted-foreground">versão {base.versao}</span>
            </div>
            {base.detalheLogin && (
              <p className="text-sm text-foreground [overflow-wrap:anywhere]">{base.detalheLogin}</p>
            )}

            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Portal</dt>
                <dd className="[overflow-wrap:anywhere]">
                  {base.urlId ? `${base.urlId} ${portalNome ?? ''}`.trim() : 'sem portal'}
                </dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Código da empresa</dt>
                <dd className="[overflow-wrap:anywhere]">{base.codigoEmpresa || '—'}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Testado em</dt>
                <dd className="tabular-nums">{dataHora(base.testadoEm)}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Teste pedido em</dt>
                <dd className="tabular-nums">{dataHora(base.testePedidoEm)}</dd>
              </div>
              <div className="col-span-2 grid gap-0.5">
                <dt className="text-xs text-muted-foreground">URL de login</dt>
                <dd className="[overflow-wrap:anywhere]">{base.url || '—'}</dd>
              </div>
              {base.origemAba && (
                <div className="col-span-2 grid gap-0.5">
                  <dt className="text-xs text-muted-foreground">Origem do cadastro</dt>
                  <dd className="[overflow-wrap:anywhere]">
                    {base.origemAba}
                    {base.origemLinha ? ` · linha ${base.origemLinha}` : ''}
                  </dd>
                </div>
              )}
            </dl>

            <section
              aria-labelledby="acesso-corrigir-titulo"
              className="grid gap-3 rounded-lg border border-border bg-muted/40 p-4"
            >
              <div className="grid gap-0.5">
                <h2 id="acesso-corrigir-titulo" className="text-sm font-semibold text-foreground">
                  {pendente ? 'Corrigir e re-testar' : 'Editar acesso'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {pendente
                    ? 'Ajuste usuário, senha ou código da empresa e reenvie o teste. Se o campo mudar, você confirma antes.'
                    : 'Alterações na credencial pedem um novo teste para valer no próximo login.'}
                </p>
              </div>
              {erro && <ErrorState title="Não foi possível concluir a ação" error={erro} />}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Cliente" className="sm:col-span-2">
                  <Input
                    value={form.cliente}
                    maxLength={300}
                    onChange={(e) => setForm({ ...form, cliente: e.target.value })}
                  />
                </Field>
                <Field label="Usuário">
                  <Input
                    value={form.usuario}
                    maxLength={300}
                    autoComplete="off"
                    onChange={(e) => setForm({ ...form, usuario: e.target.value })}
                  />
                </Field>
                <Field label="Senha">
                  <Input
                    value={form.senha}
                    maxLength={300}
                    autoComplete="off"
                    onChange={(e) => setForm({ ...form, senha: e.target.value })}
                  />
                </Field>
                <Field label="Código da empresa">
                  <Input
                    value={form.codigoEmpresa}
                    maxLength={200}
                    autoComplete="off"
                    onChange={(e) => setForm({ ...form, codigoEmpresa: e.target.value })}
                  />
                </Field>
                <Field label="URL de login">
                  <Input
                    value={form.url}
                    maxLength={2048}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                  />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm font-normal text-foreground">
                <Checkbox
                  checked={form.ativo}
                  onCheckedChange={(valor) => setForm({ ...form, ativo: Boolean(valor) })}
                />
                Ativo (entra nas rodadas de login)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" disabled={ocupado} onClick={solicitarSalvar}>
                  {ocupado ? 'Aguarde…' : pendente ? 'Salvar e re-testar' : 'Salvar acesso'}
                </Button>
                <Button type="button" variant="outline" disabled={ocupado} onClick={() => void pedirTeste()}>
                  Pedir teste
                </Button>
                {pendente && (
                  <span className="text-xs text-muted-foreground">
                    {mudouCredencial
                      ? 'Há mudança na credencial: salvar e re-testar pede confirmação.'
                      : 'Sem mudança: reenvia o teste com a credencial atual.'}
                  </span>
                )}
              </div>
            </section>

            <div className="grid gap-2">
              <h3 className="text-sm font-semibold text-foreground">Histórico</h3>
              {histCarregando && !historico && (
                <p role="status" className="text-sm text-muted-foreground">
                  Carregando o histórico…
                </p>
              )}
              {histErro && (
                <ErrorState
                  title="Não foi possível carregar o histórico"
                  error={histErro}
                  onRetry={() => void carregarHistorico(base.id)}
                />
              )}
              {historico && (
                <Timeline
                  label="Histórico do acesso"
                  entries={entradasHistorico(historico)}
                  empty="Nenhuma alteração registrada para este acesso."
                />
              )}
            </div>
          </>
        )}
      </Inspector>

      <ConfirmDialog
        open={confirmar}
        onOpenChange={setConfirmar}
        title="Salvar a credencial e reenviar o teste?"
        description="Os campos alterados serão salvos no acesso e o teste de login será reenviado. O resultado volta no status do acesso e nos Logs."
        confirmLabel="Salvar e re-testar"
        loading={ocupado}
        onConfirm={salvarEReTestar}
      />
    </>
  );
}
