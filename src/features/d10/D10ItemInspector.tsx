import { useCallback, useEffect, useState } from 'react';
import { d10Rpc, type D10LoginItem } from './api';
import { portaisCall, SITUACOES, type Acesso } from '@/features/portais/api';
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
import { Input } from '@/components/ui/input';

const ETAPA_LOGIN: Record<string, string> = {
  elegivel: 'Contrato elegível no D-10',
  credencial_vinculada: 'Credencial vinculada',
  reaproveitado: 'Login aproveitado (conf. há menos de 7 dias)',
  enviado: 'Pedido de login enviado ao Galt',
  tentativa: 'Tentativa do Galt',
  resultado: 'Resultado do login',
};

const ETAPA_TOM: Record<string, StatusTone> = {
  elegivel: 'info',
  credencial_vinculada: 'info',
  reaproveitado: 'ok',
  enviado: 'warn',
  tentativa: 'info',
  resultado: 'neutral',
};

function dataCurta(iso: string) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function dataHora(valor: string | null) {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Selo do status do item de login (mesmo tom em kanban e Inspector). */
export function SeloLoginItem({ status }: { status: string }) {
  if (status === 'logado') return <StatusBadge tone="ok" dot>Login confirmado</StatusBadge>;
  if (status === 'falha') return <StatusBadge tone="bad" dot>Falha no login</StatusBadge>;
  if (status === 'enviado') return <StatusBadge tone="warn" dot>Aguardando Galt</StatusBadge>;
  if (status === 'sem_credencial') return <StatusBadge tone="neutral" dot>Sem credencial</StatusBadge>;
  if (status === 'concluido') return <StatusBadge tone="ok" dot>Concluído</StatusBadge>;
  return <StatusBadge tone="info" dot>Pendente</StatusBadge>;
}

function eventosTimeline(item: D10LoginItem): TimelineEntry[] {
  return item.eventos.map((e) => ({
    key: e.id,
    em: e.em,
    label: ETAPA_LOGIN[e.etapa] ?? e.etapa,
    detail: e.detalhe,
    meta: e.ator ? `por ${e.ator}` : undefined,
    tone: ETAPA_TOM[e.etapa] ?? 'info',
  }));
}

type Props = {
  item: D10LoginItem | null;
  execucaoId: number | null;
  onClose: () => void;
  /** Recarrega o kanban depois de salvar/reenviar. */
  onChanged: () => void | Promise<void>;
};

/**
 * Inspector do cartão do kanban da D-10: dados do contrato, linha do tempo e
 * "Corrigir e re-testar" para um item em falha (edita a credencial e reenvia ao Galt).
 */
export function D10ItemInspector({ item, execucaoId, onClose, onChanged }: Props) {
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [carregandoAcesso, setCarregandoAcesso] = useState(false);
  const [erroAcesso, setErroAcesso] = useState('');
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [codigoEmpresa, setCodigoEmpresa] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const itemId = item?.id ?? null;
  const acessoId = item?.acessoId ?? null;

  const carregarAcesso = useCallback(async (id: string) => {
    setCarregandoAcesso(true);
    setErroAcesso('');
    try {
      const a = await portaisCall<Acesso>('acessos.obter', { id });
      setAcesso(a);
      setUsuario(a.usuario);
      setSenha(a.senha);
      setCodigoEmpresa(a.codigoEmpresa);
    } catch (e) {
      setErroAcesso(e instanceof Error ? e.message : 'Não foi possível carregar a credencial.');
    } finally {
      setCarregandoAcesso(false);
    }
  }, []);

  useEffect(() => {
    setAcesso(null);
    setErroAcesso('');
    setConfirmar(false);
    if (acessoId) void carregarAcesso(acessoId);
  }, [itemId, acessoId, carregarAcesso]);

  const alterou = Boolean(
    acesso &&
      (usuario !== acesso.usuario || senha !== acesso.senha || codigoEmpresa !== acesso.codigoEmpresa),
  );

  async function reenviar() {
    if (!item) return;
    setOcupado(true);
    setErroAcesso('');
    try {
      let atual = acesso;
      if (alterou && atual) {
        atual = await portaisCall<Acesso>('acessos.salvar', {
          id: atual.id,
          versao: atual.versao,
          usuario,
          senha,
          codigoEmpresa,
        });
        setAcesso(atual);
      }
      await d10Rpc('login_reenviar', { item_id: item.id });
      avisarFeito(
        alterou ? 'Credencial salva e teste reenviado.' : 'Teste de login reenviado.',
        'A nova tentativa aparece na linha do tempo do contrato.',
      );
      await onChanged();
    } catch (e) {
      setErroAcesso(e instanceof Error ? e.message : 'Não foi possível reenviar o teste.');
      avisarErro('Não foi possível reenviar o teste.', e);
    } finally {
      setOcupado(false);
      setConfirmar(false);
    }
  }

  function solicitarReenvio() {
    if (alterou) setConfirmar(true);
    else void reenviar();
  }

  return (
    <>
      <Inspector
        open={Boolean(item)}
        onOpenChange={(aberto) => {
          if (!aberto) onClose();
        }}
        title={item?.cliente || 'Contrato sem cliente'}
        description={
          item
            ? [item.operadora, item.produto].filter(Boolean).join(' · ') || 'Contrato do D-10'
            : ''
        }
      >
        {item && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <SeloLoginItem status={item.status} />
              <span className="text-xs text-muted-foreground">
                Execução #{execucaoId ?? '—'}
                {item.tentativaId ? ` · tentativa ${item.tentativaId}` : ''}
              </span>
            </div>
            {item.motivo && (
              <p className="text-sm text-foreground [overflow-wrap:anywhere]">{item.motivo}</p>
            )}
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Vencimento</dt>
                <dd className="tabular-nums">
                  {item.dueDate
                    ? `${dataCurta(item.dueDate)}${
                        item.diasRestantes !== null
                          ? ` · ${item.diasRestantes === 0 ? 'hoje' : `${item.diasRestantes}d`}`
                          : ''
                      }`
                    : '—'}
                </dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Apólice</dt>
                <dd className="[overflow-wrap:anywhere]">{item.policyNumber || '—'}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Portal</dt>
                <dd className="[overflow-wrap:anywhere]">{item.portal || '—'}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Usuário</dt>
                <dd className="[overflow-wrap:anywhere]">{item.usuario || '—'}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Contrato</dt>
                <dd className="tabular-nums">{item.contratoId}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">Atualizado</dt>
                <dd className="tabular-nums">{dataHora(item.atualizadoEm)}</dd>
              </div>
            </dl>

            {item.status === 'falha' && item.acessoId && (
              <section
                aria-labelledby="d10-corrigir-titulo"
                className="grid gap-3 rounded-lg border border-border bg-muted/40 p-4"
              >
                <div className="grid gap-0.5">
                  <h2 id="d10-corrigir-titulo" className="text-sm font-semibold text-foreground">
                    Corrigir e re-testar
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Ajuste a credencial no portal e reenvie o login ao Galt. Se o campo mudar, você confirma antes.
                  </p>
                </div>
                {carregandoAcesso && (
                  <p role="status" className="text-xs text-muted-foreground">
                    Carregando a credencial vinculada…
                  </p>
                )}
                {erroAcesso && (
                  <ErrorState
                    title="Não foi possível carregar a credencial"
                    error={erroAcesso}
                    onRetry={acessoId ? () => void carregarAcesso(acessoId) : undefined}
                  />
                )}
                {acesso && (
                  <>
                    {acesso.situacaoLogin && (
                      <p className="text-xs text-muted-foreground">
                        Situação atual da credencial:{' '}
                        <span className="font-medium text-foreground">
                          {SITUACOES.find((s) => s.id === acesso.situacaoLogin)?.label ?? acesso.situacaoLogin}
                        </span>
                        {acesso.detalheLogin ? ` — ${acesso.detalheLogin}` : ''}
                      </p>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Usuário" className="sm:col-span-2">
                        <Input
                          value={usuario}
                          maxLength={300}
                          autoComplete="off"
                          onChange={(e) => setUsuario(e.target.value)}
                        />
                      </Field>
                      <Field label="Senha">
                        <Input
                          value={senha}
                          maxLength={300}
                          autoComplete="off"
                          onChange={(e) => setSenha(e.target.value)}
                        />
                      </Field>
                      <Field label="Código da empresa">
                        <Input
                          value={codigoEmpresa}
                          maxLength={200}
                          autoComplete="off"
                          onChange={(e) => setCodigoEmpresa(e.target.value)}
                        />
                      </Field>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="secondary" disabled={ocupado} onClick={solicitarReenvio}>
                        {ocupado ? 'Reenviando…' : 'Salvar e re-testar'}
                      </Button>
                      <span className="text-xs text-muted-foreground">
                        {alterou
                          ? 'Há mudança na credencial: salvar e reenviar pede confirmação.'
                          : 'Sem mudança: reenvia o teste com a credencial atual.'}
                      </span>
                    </div>
                  </>
                )}
              </section>
            )}

            {item.status === 'falha' && !item.acessoId && (
              <p className="text-sm text-muted-foreground">
                Este contrato não tem credencial vinculada. Cadastre o acesso em “Acessos aos portais”.
              </p>
            )}

            <div className="grid gap-2">
              <h3 className="text-sm font-semibold text-foreground">Linha do tempo</h3>
              <Timeline
                label="Linha do tempo do login"
                entries={eventosTimeline(item)}
                empty="Nenhum evento registrado para este contrato."
              />
            </div>
          </>
        )}
      </Inspector>

      <ConfirmDialog
        open={confirmar}
        onOpenChange={setConfirmar}
        title="Salvar a credencial e reenviar o login?"
        description="Os campos alterados serão salvos no acesso e o Galt vai tentar o login de novo com a credencial corrigida. A nova tentativa aparece na linha do tempo deste contrato."
        confirmLabel="Salvar e re-testar"
        loading={ocupado}
        onConfirm={reenviar}
      />
    </>
  );
}
