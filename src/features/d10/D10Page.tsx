import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  d10Rpc,
  iniciarD10,
  type D10Contrato,
  type D10Execucao,
  type D10Log,
  type D10Resumo,
} from './api';
import { SITUACOES } from '@/features/portais/api';
import {
  DataTable,
  ErrorState,
  Field,
  KpiCard,
  PageHeader,
  StatusBadge,
  avisarErro,
  avisarFeito,
  useCompactViewport,
  useUrlParams,
  useUrlSort,
  type DataTableColumn,
  type StatusTone,
} from '@/components/tua';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

function hora(valor: string | null) {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', { hour12: false });
}

function dataHora(valor: string | null) {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function duracao(inicio: string, fim: string | null) {
  const a = new Date(inicio).getTime();
  const b = fim ? new Date(fim).getTime() : Date.now();
  if (Number.isNaN(a) || Number.isNaN(b)) return '';
  const s = Math.max(0, Math.round((b - a) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}min ${s % 60}s`;
}

function dataCurta(iso: string) {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function rotuloLogin(id: string | null | undefined) {
  if (!id) return 'Sem credencial';
  return SITUACOES.find((x) => x.id === id)?.label ?? id;
}

const STATUS_LABEL: Record<string, string> = {
  pendente: 'Na fila',
  rodando: 'Rodando',
  concluida: 'Concluída',
  erro: 'Erro',
};

const STATUS_TOM: Record<string, StatusTone> = {
  pendente: 'warn',
  rodando: 'info',
  concluida: 'ok',
  erro: 'bad',
};

const LOGIN_TOM: Record<string, StatusTone> = {
  logado: 'ok',
  recusado: 'bad',
  impedido: 'warn',
  inconclusivo: 'info',
  dados_pendentes: 'warn',
  erro: 'bad',
};

/** O `table { min-width: 865px }` legado de globals.css não vale para as tabelas do kit. */
const TABELA_AJUSTADA = '[&_table]:min-w-0 [&_td]:whitespace-normal [&_th]:whitespace-normal';

export function D10Page() {
  const [resumo, setResumo] = useState<D10Resumo | null>(null);
  const [contratos, setContratos] = useState<D10Contrato[]>([]);
  const [execucoes, setExecucoes] = useState<D10Execucao[]>([]);
  const [atual, setAtual] = useState<{ execucao: D10Execucao; logs: D10Log[] } | null>(null);
  const [acompanhando, setAcompanhando] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [agora, setAgora] = useState(Date.now());
  const inicioRef = useRef<number>(0);
  const compacta = useCompactViewport();
  /* Busca, filtro de login e ordenação na URL: o link reproduz a visão. */
  const [filtros, setFiltros] = useUrlParams(['q', 'login'] as const);
  const busca = filtros.q;
  const filtroLogin = filtros.login;
  const setBusca = (valor: string) => setFiltros({ q: valor });
  const setFiltroLogin = (valor: string) => setFiltros({ login: valor });
  const [sort, setSort] = useUrlSort(
    'ord',
    compacta ? ['contrato', 'vence', 'login'] : ['cliente', 'operadora', 'produto', 'apolice', 'vence', 'dias', 'login'],
  );

  const carregarDados = useCallback(async () => {
    setErro('');
    try {
      const [r, lista, hist] = await Promise.all([
        d10Rpc<D10Resumo | null>('resumo'),
        d10Rpc<D10Contrato[]>('listar'),
        d10Rpc<D10Execucao[]>('execucoes'),
      ]);
      setResumo(r);
      setContratos(lista);
      setExecucoes(hist);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o D-10.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregarDados();
  }, [carregarDados]);

  useEffect(() => {
    if (!acompanhando) return;
    let parar = false;
    const consultar = async () => {
      try {
        const r = await d10Rpc<{ execucao: D10Execucao; logs: D10Log[] }>('execucao', { id: acompanhando });
        if (parar) return;
        setAtual(r);
        if (r.execucao.status === 'concluida' || r.execucao.status === 'erro') {
          setAcompanhando(null);
          setOcupado(false);
          if (r.execucao.status === 'concluida') avisarFeito('D-10 concluído.', 'Os contratos abaixo já estão atualizados.');
          else avisarErro('O D-10 terminou com erro.', r.execucao.erro);
          await carregarDados();
        }
      } catch {
        // tenta de novo no próximo ciclo
      }
    };
    void consultar();
    const id = window.setInterval(() => void consultar(), 2000);
    return () => {
      parar = true;
      window.clearInterval(id);
    };
  }, [acompanhando, carregarDados]);

  useEffect(() => {
    if (!acompanhando) return;
    const id = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [acompanhando]);

  async function rodar() {
    setErro('');
    setOcupado(true);
    try {
      const r = await iniciarD10();
      inicioRef.current = Date.now();
      setAgora(Date.now());
      setAtual({
        execucao: {
          id: r.execucaoId,
          data_ref: '',
          status: 'pendente',
          origem: 'app',
          iniciado_em: new Date().toISOString(),
          concluido_em: null,
          erro: null,
          dias: 10,
          janela_de: null,
          janela_ate: null,
          contratos_ativos: null,
          candidatos: null,
          total: null,
        },
        logs: [],
      });
      setAcompanhando(r.execucaoId);
      avisarFeito('D-10 iniciado.', 'Os logs aparecem abaixo em tempo real.');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível iniciar o D-10.');
      setOcupado(false);
    }
  }

  async function verExecucao(id: number) {
    try {
      const r = await d10Rpc<{ execucao: D10Execucao; logs: D10Log[] }>('execucao', { id });
      setAtual(r);
      if (r.execucao.status === 'pendente' || r.execucao.status === 'rodando') setAcompanhando(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir a execução.');
    }
  }

  const kpiLogin = useMemo(() => {
    let logado = 0, sem = 0, desatualizada = 0, outro = 0;
    for (const c of contratos) {
      if (!c.loginSituacao) sem++;
      else if (c.loginSituacao === 'logado') logado++;
      else if (c.loginSituacao === 'recusado') desatualizada++;
      else outro++;
    }
    return { logado, sem, desatualizada, outro };
  }, [contratos]);

  const passaLogin = useCallback((c: D10Contrato) => {
    if (!filtroLogin) return true;
    if (filtroLogin === 'sem') return !c.loginSituacao;
    if (filtroLogin === 'pendente') return !!c.loginSituacao && c.loginSituacao !== 'logado';
    return c.loginSituacao === filtroLogin;
  }, [filtroLogin]);

  const lista = useMemo(() => {
    const termo = busca.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!termo) return contratos.filter(passaLogin);
    return contratos.filter(passaLogin).filter((c) =>
      [c.cliente, c.operadora, c.produto, c.policyNumber]
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .includes(termo),
    );
  }, [contratos, busca, passaLogin]);

  const emAndamento = acompanhando !== null;
  const logs = atual?.logs ?? [];
  const statusAtual = atual?.execucao.status ?? '';

  const celulaLogin = (c: D10Contrato) => (
    <div className="grid justify-items-start gap-1">
      <StatusBadge tone={LOGIN_TOM[c.loginSituacao ?? ''] ?? 'neutral'} dot className="max-w-full whitespace-normal text-left">
        {rotuloLogin(c.loginSituacao)}
      </StatusBadge>
      {(c.loginPortal || c.loginUsuario) && (
        <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {c.loginPortal}
          {c.loginPortal && c.loginUsuario ? ' · ' : ''}
          {c.loginUsuario}
        </span>
      )}
    </div>
  );

  const colunasContratosDesktop: DataTableColumn<D10Contrato>[] = [
    { id: 'cliente', header: 'Cliente', kind: 'text', value: (c) => c.cliente, cell: (c) => <span className="break-words">{c.cliente}</span> },
    { id: 'operadora', header: 'Operadora', kind: 'text', value: (c) => c.operadora, cell: (c) => c.operadora },
    { id: 'produto', header: 'Produto', kind: 'text', value: (c) => c.produto, cell: (c) => c.produto },
    { id: 'apolice', header: 'Apólice', kind: 'text', value: (c) => c.policyNumber, cell: (c) => <span className="whitespace-nowrap">{c.policyNumber}</span> },
    { id: 'vence', header: 'Vence', kind: 'date', value: (c) => c.dueDate, cell: (c) => <span className="whitespace-nowrap">{dataCurta(c.dueDate)}</span> },
    {
      id: 'dias',
      header: 'Dias',
      kind: 'number',
      value: (c) => c.diasRestantes,
      cell: (c) => <span className="whitespace-nowrap">{c.diasRestantes === 0 ? 'hoje' : `${c.diasRestantes}d`}</span>,
    },
    { id: 'login', header: 'Login no portal', kind: 'badge', value: (c) => rotuloLogin(c.loginSituacao), cell: celulaLogin },
  ];

  const colunasContratosCelular: DataTableColumn<D10Contrato>[] = [
    {
      id: 'contrato',
      header: 'Contrato',
      kind: 'text',
      value: (c) => c.cliente,
      cell: (c) => (
        <div className="grid gap-1 [overflow-wrap:anywhere]">
          <span className="font-medium">{c.cliente}</span>
          <span className="text-xs text-muted-foreground">
            {c.operadora} · {c.produto}
          </span>
          <span className="text-xs text-muted-foreground">Apólice {c.policyNumber}</span>
        </div>
      ),
    },
    {
      id: 'vence',
      header: 'Vence',
      kind: 'date',
      width: 84,
      value: (c) => c.dueDate,
      cell: (c) => (
        <div className="grid gap-0.5">
          <span className="whitespace-nowrap tabular-nums">{dataCurta(c.dueDate)}</span>
          <span className={cn('text-xs whitespace-nowrap', c.diasRestantes === 0 ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
            {c.diasRestantes === 0 ? 'hoje' : `${c.diasRestantes}d`}
          </span>
        </div>
      ),
    },
    { id: 'login', header: 'Login no portal', kind: 'badge', value: (c) => rotuloLogin(c.loginSituacao), cell: celulaLogin },
  ];

  const colunasContratos = compacta ? colunasContratosCelular : colunasContratosDesktop;

  const colunasExecucoes: DataTableColumn<D10Execucao>[] = [
    {
      id: 'inicio',
      header: 'Início',
      kind: 'date',
      value: (e) => e.iniciado_em,
      cell: (e) => <span className="whitespace-nowrap tabular-nums">{dataHora(e.iniciado_em)}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      kind: 'badge',
      value: (e) => STATUS_LABEL[e.status] ?? e.status,
      cell: (e) => (
        <StatusBadge tone={STATUS_TOM[e.status] ?? 'neutral'} dot>
          {STATUS_LABEL[e.status] ?? e.status}
        </StatusBadge>
      ),
    },
    { id: 'origem', header: 'Origem', kind: 'text', value: (e) => e.origem, cell: (e) => e.origem },
    {
      id: 'tempo',
      header: 'Tempo',
      kind: 'text',
      value: (e) => duracao(e.iniciado_em, e.concluido_em),
      cell: (e) => <span className="whitespace-nowrap tabular-nums">{duracao(e.iniciado_em, e.concluido_em)}</span>,
    },
    {
      id: 'total',
      header: 'Total',
      kind: 'number',
      value: (e) => e.total ?? undefined,
      cell: (e) => e.total ?? '—',
    },
    {
      id: 'acoes',
      header: <span className="sr-only">Ações</span>,
      kind: 'actions',
      cell: (e) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2 text-xs"
          onClick={() => void verExecucao(e.id)}
        >
          logs
        </Button>
      ),
    },
  ];

  const colunasExecucoesCelular: DataTableColumn<D10Execucao>[] = [
    {
      id: 'execucao',
      header: 'Execução',
      kind: 'text',
      value: (e) => e.iniciado_em,
      cell: (e) => (
        <div className="grid gap-0.5 [overflow-wrap:anywhere]">
          <span className="whitespace-nowrap tabular-nums">{dataHora(e.iniciado_em)}</span>
          <span className="text-xs text-muted-foreground">
            {e.origem} · {duracao(e.iniciado_em, e.concluido_em)} · total {e.total ?? '—'}
          </span>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      kind: 'badge',
      width: 104,
      value: (e) => STATUS_LABEL[e.status] ?? e.status,
      cell: (e) => (
        <StatusBadge tone={STATUS_TOM[e.status] ?? 'neutral'} dot>
          {STATUS_LABEL[e.status] ?? e.status}
        </StatusBadge>
      ),
    },
    {
      id: 'acoes',
      header: <span className="sr-only">Ações</span>,
      kind: 'actions',
      width: 72,
      cell: (e) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2 text-xs"
          onClick={() => void verExecucao(e.id)}
        >
          logs
        </Button>
      ),
    },
  ];

  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="d10-titulo">
      <PageHeader
        titleId="d10-titulo"
        kicker="Operação D-10 · vencimentos"
        title="Vencimentos D-10"
        description={
          <>
            Entram os contratos ativos cuja próxima fatura vence em até <strong>10 dias</strong> (de hoje até
            hoje+10, no fuso de São Paulo). O pré-filtro usa o dia de vencimento do contrato (
            <code>due_day</code>) e a confirmação vem da apólice (<code>pending_invoices[].due_date</code>).
            Fonte: API do Moltrio.
          </>
        }
        actions={
          <Button type="button" onClick={() => void rodar()} disabled={ocupado || emAndamento}>
            {emAndamento ? 'Rodando…' : 'Rodar D-10 agora'}
          </Button>
        }
      />

      {erro && <ErrorState error={erro} onRetry={() => void carregarDados()} />}

      {resumo && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <KpiCard
            label="Contratos no D-10"
            value={resumo.total}
            hint={`janela ${dataCurta(resumo.janela_de)}–${dataCurta(resumo.janela_ate)} · ref. ${resumo.data_ref}`}
            tone="ok"
          />
          <KpiCard
            label="Candidatos (pré-filtro)"
            value={resumo.candidatos}
            hint="contratos com due_day na janela"
          />
          <KpiCard
            label="Contratos ativos (Moltrio)"
            value={resumo.contratos_ativos}
            hint="base consultada"
          />
        </div>
      )}

      {atual && (
        <section className="grid min-w-0 gap-2 rounded-lg border border-border bg-card p-4" aria-label="Execução e logs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-foreground">Execução #{atual.execucao.id}</h2>
            <StatusBadge tone={STATUS_TOM[statusAtual] ?? 'neutral'} dot>
              {STATUS_LABEL[statusAtual] ?? statusAtual}
              {statusAtual === 'rodando' && ` · ${duracao(atual.execucao.iniciado_em, new Date(agora).toISOString())}`}
              {statusAtual === 'concluida' && ` em ${duracao(atual.execucao.iniciado_em, atual.execucao.concluido_em)}`}
            </StatusBadge>
          </div>
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            Origem: {atual.execucao.origem} · iniciada {hora(atual.execucao.iniciado_em)}
            {atual.execucao.concluido_em ? ` · concluída ${hora(atual.execucao.concluido_em)}` : ''}
            {atual.execucao.erro ? ` · ${atual.execucao.erro}` : ''}
          </p>
          {logs.length === 0 ? (
            <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
              Aguardando os primeiros logs…
            </p>
          ) : (
            <ol className="grid max-h-[240px] gap-1 overflow-auto font-mono text-xs" aria-live="polite">
              {logs.map((l) => (
                <li key={l.id} className="grid grid-cols-[5.2rem_1fr] gap-2">
                  <time className="text-muted-foreground">{hora(l.em)}</time>
                  <span className={cn('[overflow-wrap:anywhere]', l.nivel === 'erro' && 'text-[#8f2a24]')}>
                    {l.mensagem}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <section className="grid min-w-0 gap-3">
        <h2 className="text-base font-semibold text-foreground">Contratos no D-10 de hoje</h2>

        {contratos.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="ok" dot>
              Login confirmado: {kpiLogin.logado}
            </StatusBadge>
            <StatusBadge tone="bad" dot>
              Credencial desatualizada: {kpiLogin.desatualizada}
            </StatusBadge>
            <StatusBadge tone="warn" dot>
              Outras pendências: {kpiLogin.outro}
            </StatusBadge>
            <StatusBadge tone="neutral" dot>
              Sem credencial: {kpiLogin.sem}
            </StatusBadge>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <Field label="Buscar contrato" className="min-w-[200px] flex-1 basis-[260px]">
            <Input
              type="search"
              placeholder="Cliente, operadora, produto ou apólice"
              value={busca}
              className="h-9"
              onChange={(e) => setBusca(e.target.value)}
            />
          </Field>
          <Select value={filtroLogin || 'todos'} onValueChange={(valor) => setFiltroLogin(valor === 'todos' ? '' : valor)}>
            <Field label="Login no portal" className="w-full sm:w-[230px]">
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
            </Field>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="logado">Login confirmado</SelectItem>
              <SelectItem value="pendente">Não confirmados</SelectItem>
              <SelectItem value="recusado">Credencial desatualizada</SelectItem>
              <SelectItem value="sem">Sem credencial</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <DataTable
          data={lista}
          columns={colunasContratos}
          rowId={(c) => `${c.contratoId}-${c.dueDate}`}
          loading={carregando}
          emptyTitle={contratos.length === 0 ? 'Nenhum snapshot do D-10 ainda' : 'Nenhum contrato com esses filtros'}
          emptyDescription={
            contratos.length === 0
              ? 'Rode o D-10 agora para gerar o lote de hoje.'
              : 'Ajuste a busca ou o filtro de login no portal.'
          }
          pageSize={25}
          sort={sort}
          onSortChange={setSort}
          exportCsv
          exportFileName="d10-contratos.csv"
          footerNote={contratos.length > 0 && (busca.trim() || filtroLogin) ? 'filtro ativo' : undefined}
          className={TABELA_AJUSTADA}
        />
      </section>

      {execucoes.length > 0 && (
        <section className="grid min-w-0 gap-3">
          <h2 className="text-base font-semibold text-foreground">Últimas execuções</h2>
          <DataTable
            data={execucoes}
            columns={compacta ? colunasExecucoesCelular : colunasExecucoes}
            rowId={(e) => String(e.id)}
            density="compact"
            pageSize={false}
            emptyTitle="Nenhuma execução registrada"
            className={TABELA_AJUSTADA}
          />
        </section>
      )}
    </section>
  );
}
