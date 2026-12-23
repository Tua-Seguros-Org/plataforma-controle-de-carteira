import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  d10Rpc,
  iniciarD10,
  loginItens,
  type D10Contrato,
  type D10Execucao,
  type D10LoginItem,
  type D10LoginItens,
  type D10Log,
  type D10Resumo,
} from './api';
import { SITUACOES } from '@/features/portais/api';
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  KanbanBoard,
  KpiCard,
  PageHeader,
  StatusBadge,
  Timeline,
  avisarErro,
  avisarFeito,
  useCompactViewport,
  useUrlParams,
  useUrlSort,
  type DataTableColumn,
  type KanbanColumnDef,
  type StatusTone,
  type TimelineEntry,
} from '@/components/tua';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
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

type Visao = 'lista' | 'kanban';

/** Lista | kanban: escolha guardada no navegador (estado de exibição). */
const VISAO_KEY = 'tua.d10.visao';

function visaoSalva(): Visao {
  try {
    return window.localStorage.getItem(VISAO_KEY) === 'kanban' ? 'kanban' : 'lista';
  } catch {
    return 'lista';
  }
}

function salvarVisao(valor: Visao) {
  try {
    window.localStorage.setItem(VISAO_KEY, valor);
  } catch {
    /* estado de exibição: se o navegador bloquear o localStorage, segue sem persistir */
  }
}

function normalizarTexto(valor: string) {
  return valor
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Colunas do kanban de logins por execução. */
const COLUNAS_LOGIN: KanbanColumnDef[] = [
  {
    id: 'pendente',
    title: 'Pendente',
    shortTitle: 'Pendente',
    tone: 'warn',
    empty: 'Nada pendente nesta execução.',
  },
  { id: 'logado', title: 'Login confirmado', shortTitle: 'Confirmado', tone: 'ok', empty: 'Nenhum login confirmado ainda.' },
  { id: 'falha', title: 'Login com falha', shortTitle: 'Falha', tone: 'bad', empty: 'Nenhuma falha de login.' },
  {
    id: 'concluido',
    title: 'Concluído',
    shortTitle: 'Concluído',
    tone: 'neutral',
    empty: 'Vazia por enquanto: é a coluna dos contratos com fatura ou boleto resolvidos numa próxima etapa.',
  },
];

function colunaDoLogin(status: string) {
  if (status === 'logado') return 'logado';
  if (status === 'falha') return 'falha';
  if (status === 'concluido') return 'concluido';
  return 'pendente';
}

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
  const [visao, setVisao] = useState<Visao>(visaoSalva);
  const [kanban, setKanban] = useState<D10LoginItens | null>(null);
  const [kanbanExec, setKanbanExec] = useState<number | null>(null);
  const [kanbanTick, setKanbanTick] = useState(0);
  const [kanbanErro, setKanbanErro] = useState('');
  const [kanbanCarregando, setKanbanCarregando] = useState(false);
  const [itemAberto, setItemAberto] = useState<number | null>(null);
  /* Busca, filtros e ordenação na URL: o link reproduz a visão. */
  const [filtros, setFiltros] = useUrlParams(['q', 'login', 'op'] as const);
  const busca = filtros.q;
  const filtroLogin = filtros.login;
  const filtroOperadora = filtros.op;
  const setBusca = (valor: string) => setFiltros({ q: valor });
  const setFiltroLogin = (valor: string) => setFiltros({ login: valor });

  function trocarVisao(nova: Visao) {
    setVisao(nova);
    salvarVisao(nova);
  }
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
          if (r.execucao.status === 'concluida') {
            avisarFeito('D-10 concluído.', 'Contratos e itens de login atualizados.');
            setKanbanExec(r.execucao.id);
            setKanbanTick((n) => n + 1);
          } else avisarErro('O D-10 terminou com erro.', r.execucao.erro);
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

  const carregarKanban = useCallback(async (execId: number | null) => {
    setKanbanErro('');
    setKanbanCarregando(true);
    try {
      const r = await loginItens(execId);
      setKanban(r);
    } catch (e) {
      setKanbanErro(e instanceof Error ? e.message : 'Não foi possível carregar os logins da execução.');
    } finally {
      setKanbanCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (visao !== 'kanban') return;
    void carregarKanban(kanbanExec);
  }, [visao, kanbanExec, kanbanTick, carregarKanban]);

  const execKanban = kanban?.execucaoId ? execucoes.find((e) => e.id === kanban.execucaoId) : undefined;
  const temEnviado = (kanban?.itens ?? []).some((i) => i.status === 'enviado');
  const execRodando = execKanban?.status === 'pendente' || execKanban?.status === 'rodando';
  const recemConcluida =
    !!execKanban &&
    execKanban.status === 'concluida' &&
    (kanban?.itens.length ?? 0) === 0 &&
    Date.now() - new Date(execKanban.concluido_em ?? execKanban.iniciado_em).getTime() < 120000;
  const precisaPoll = visao === 'kanban' && (temEnviado || execRodando || recemConcluida);

  /* Atualiza o quadro a cada 2 s enquanto houver login aguardando o Galt (ou a execução rodando). */
  useEffect(() => {
    if (!precisaPoll) return;
    const id = window.setInterval(() => void carregarKanban(kanbanExec), 2000);
    return () => window.clearInterval(id);
  }, [precisaPoll, carregarKanban, kanbanExec]);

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

  const itensKanban = useMemo(() => kanban?.itens ?? [], [kanban]);
  const operadorasKanban = useMemo(
    () =>
      Array.from(new Set(itensKanban.map((i) => i.operadora).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [itensKanban],
  );
  const itensKanbanFiltrados = useMemo(() => {
    const termo = normalizarTexto(busca);
    return itensKanban.filter((i) => {
      if (filtroOperadora && i.operadora !== filtroOperadora) return false;
      if (!termo) return true;
      return normalizarTexto([i.cliente, i.operadora, i.produto, i.policyNumber].join(' ')).includes(termo);
    });
  }, [itensKanban, filtroOperadora, busca]);
  const itemSelecionado = itemAberto ? itensKanban.find((i) => i.id === itemAberto) ?? null : null;

  const seloLoginItem = (status: string) => {
    if (status === 'logado') return <StatusBadge tone="ok" dot>Login confirmado</StatusBadge>;
    if (status === 'falha') return <StatusBadge tone="bad" dot>Falha no login</StatusBadge>;
    if (status === 'enviado') return <StatusBadge tone="warn" dot>Aguardando Galt</StatusBadge>;
    if (status === 'sem_credencial') return <StatusBadge tone="neutral" dot>Sem credencial</StatusBadge>;
    if (status === 'concluido') return <StatusBadge tone="ok" dot>Concluído</StatusBadge>;
    return <StatusBadge tone="info" dot>Pendente</StatusBadge>;
  };

  const cartaoLogin = (item: D10LoginItem) => (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <span className="min-w-0 flex-1 basis-[55%] text-sm font-medium text-foreground [overflow-wrap:anywhere]">
          {item.cliente || 'Contrato sem cliente'}
        </span>
        {seloLoginItem(item.status)}
      </div>
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {item.operadora}
        {item.produto ? ` · ${item.produto}` : ''}
      </p>
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
        <span className="whitespace-nowrap tabular-nums">
          {item.dueDate ? `Vence ${dataCurta(item.dueDate)}` : 'Sem vencimento'}
          {item.diasRestantes !== null ? ` · ${item.diasRestantes === 0 ? 'hoje' : `${item.diasRestantes}d`}` : ''}
        </span>
        {item.policyNumber ? ` · Apólice ${item.policyNumber}` : ''}
      </p>
      {item.status === 'falha' && item.motivo && (
        <p className="text-xs font-medium text-[#8f2a24] [overflow-wrap:anywhere]">{item.motivo}</p>
      )}
    </div>
  );

  const eventosTimeline = (item: D10LoginItem): TimelineEntry[] =>
    item.eventos.map((e) => ({
      key: e.id,
      em: e.em,
      label: ETAPA_LOGIN[e.etapa] ?? e.etapa,
      detail: e.detalhe,
      meta: e.ator ? `por ${e.ator}` : undefined,
      tone: ETAPA_TOM[e.etapa] ?? 'neutral',
    }));

  const secaoKanban = (
    <section className="grid min-w-0 gap-3" aria-labelledby="d10-logins-titulo">
      <div className="grid gap-1">
        <h2 id="d10-logins-titulo" className="text-base font-semibold text-foreground">
          Logins da execução
        </h2>
        <p className="text-xs text-muted-foreground">
          Um cartão por contrato da execução: a situação do login na credencial vinculada define a coluna. Clique num
          cartão para ver a linha do tempo.
        </p>
      </div>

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
        <Select
          value={filtroOperadora || 'todas'}
          onValueChange={(valor) => setFiltros({ op: valor === 'todas' ? '' : valor })}
        >
          <Field label="Operadora" className="w-full sm:w-[230px]">
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="todas">Todas</SelectItem>
            {operadorasKanban.map((o) => (
              <SelectItem key={o} value={o}>
                {o}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={kanbanExec ? String(kanbanExec) : 'atual'}
          onValueChange={(valor) => {
            setItemAberto(null);
            setKanbanExec(valor === 'atual' ? null : Number(valor));
          }}
        >
          <Field label="Execução" className="w-full sm:w-[280px]">
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="atual">Mais recente com logins</SelectItem>
            {execucoes.map((e) => (
              <SelectItem key={e.id} value={String(e.id)}>
                #{e.id} · {dataHora(e.iniciado_em)} · {STATUS_LABEL[e.status] ?? e.status}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {kanbanErro && <ErrorState error={kanbanErro} onRetry={() => void carregarKanban(kanbanExec)} />}

      {!kanban && kanbanCarregando && (
        <p role="status" className="text-sm text-muted-foreground">
          Carregando os logins da execução…
        </p>
      )}

      {kanban && itensKanban.length === 0 && (
        <EmptyState
          title="Sem itens de login nesta execução"
          description={
            kanban.execucaoId
              ? 'Esta execução ainda não tem itens de login. Eles aparecem assim que o D-10 termina de rodar (e o snapshot do dia é gravado).'
              : 'Rode o D-10 para montar os itens de login da execução.'
          }
        />
      )}

      {kanban && itensKanban.length > 0 && itensKanbanFiltrados.length === 0 && (
        <EmptyState
          title="Nenhum contrato com esses filtros"
          description="Ajuste a busca ou a operadora."
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => setFiltros({ q: '', op: '' })}>
              Limpar filtros
            </Button>
          }
        />
      )}

      {itensKanbanFiltrados.length > 0 && (
        <KanbanBoard
          columns={COLUNAS_LOGIN}
          items={itensKanbanFiltrados}
          columnId={(i) => colunaDoLogin(i.status)}
          cardKey={(i) => i.id}
          renderCard={cartaoLogin}
          onItemClick={(i) => setItemAberto(i.id)}
          label="Logins da execução por etapa"
        />
      )}

      {precisaPoll && (
        <p role="status" className="text-xs text-muted-foreground">
          Atualizando a cada 2 s enquanto houver login aguardando o Galt.
        </p>
      )}
    </section>
  );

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
          <>
            <div
              role="group"
              aria-label="Visualização do D-10"
              className="inline-flex rounded-md border border-border bg-card p-0.5"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={visao === 'lista'}
                className={cn('h-8 border-0 px-3 text-xs', visao === 'lista' && 'bg-muted text-foreground')}
                onClick={() => trocarVisao('lista')}
              >
                Lista
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={visao === 'kanban'}
                className={cn('h-8 border-0 px-3 text-xs', visao === 'kanban' && 'bg-muted text-foreground')}
                onClick={() => trocarVisao('kanban')}
              >
                Kanban
              </Button>
            </div>
            <Button type="button" onClick={() => void rodar()} disabled={ocupado || emAndamento}>
              {emAndamento ? 'Rodando…' : 'Rodar D-10 e disparar logins'}
            </Button>
          </>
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

      {visao === 'lista' && (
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
      )}

      {visao === 'kanban' && secaoKanban}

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

      <Sheet
        open={!!itemSelecionado}
        onOpenChange={(aberto) => {
          if (!aberto) setItemAberto(null);
        }}
      >
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          {itemSelecionado && (
            <>
              <SheetHeader>
                <SheetTitle className="pr-6 [overflow-wrap:anywhere]">
                  {itemSelecionado.cliente || 'Contrato sem cliente'}
                </SheetTitle>
                <SheetDescription>
                  {itemSelecionado.operadora}
                  {itemSelecionado.produto ? ` · ${itemSelecionado.produto}` : ''}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-4 grid gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  {seloLoginItem(itemSelecionado.status)}
                  <span className="text-xs text-muted-foreground">
                    Execução #{kanban?.execucaoId ?? '—'}
                    {itemSelecionado.tentativaId ? ` · tentativa ${itemSelecionado.tentativaId}` : ''}
                  </span>
                </div>
                {itemSelecionado.motivo && (
                  <p className="text-sm text-foreground [overflow-wrap:anywhere]">{itemSelecionado.motivo}</p>
                )}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div className="grid gap-0.5">
                    <dt className="text-xs text-muted-foreground">Vencimento</dt>
                    <dd className="tabular-nums">
                      {itemSelecionado.dueDate
                        ? `${dataCurta(itemSelecionado.dueDate)}${
                            itemSelecionado.diasRestantes !== null
                              ? ` · ${itemSelecionado.diasRestantes === 0 ? 'hoje' : `${itemSelecionado.diasRestantes}d`}`
                              : ''
                          }`
                        : '—'}
                    </dd>
                  </div>
                  <div className="grid gap-0.5">
                    <dt className="text-xs text-muted-foreground">Apólice</dt>
                    <dd className="[overflow-wrap:anywhere]">{itemSelecionado.policyNumber || '—'}</dd>
                  </div>
                  <div className="grid gap-0.5">
                    <dt className="text-xs text-muted-foreground">Portal</dt>
                    <dd className="[overflow-wrap:anywhere]">{itemSelecionado.portal || '—'}</dd>
                  </div>
                  <div className="grid gap-0.5">
                    <dt className="text-xs text-muted-foreground">Usuário</dt>
                    <dd className="[overflow-wrap:anywhere]">{itemSelecionado.usuario || '—'}</dd>
                  </div>
                  <div className="grid gap-0.5">
                    <dt className="text-xs text-muted-foreground">Contrato</dt>
                    <dd className="tabular-nums">{itemSelecionado.contratoId}</dd>
                  </div>
                  <div className="grid gap-0.5">
                    <dt className="text-xs text-muted-foreground">Atualizado</dt>
                    <dd className="tabular-nums">{dataHora(itemSelecionado.atualizadoEm)}</dd>
                  </div>
                </dl>
                <div className="grid gap-2">
                  <h3 className="text-sm font-semibold text-foreground">Linha do tempo</h3>
                  <Timeline
                    label="Linha do tempo do login"
                    entries={eventosTimeline(itemSelecionado)}
                    empty="Nenhum evento registrado para este contrato."
                  />
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
