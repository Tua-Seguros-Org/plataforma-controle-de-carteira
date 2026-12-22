import { useCallback, useEffect, useMemo, useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { portaisCall, SITUACOES, type Acesso, type HistoricoItem, type PortalUrl } from './api';
import {
  DataTable,
  ErrorState,
  Field,
  KpiCard,
  PageHeader,
  StatusBadge,
  avisarFeito,
  useCompactViewport,
  useUrlParams,
  useUrlSort,
  type DataTableColumn,
  type StatusTone,
} from '@/components/tua';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

type Rascunho = {
  cliente: string;
  url: string;
  codigoEmpresa: string;
  usuario: string;
  senha: string;
  ativo: boolean;
};

const PENDENTES = new Set(['recusado', 'impedido', 'inconclusivo', 'dados_pendentes', 'erro']);

/** Tom do selo de login: mesmo significado, mesma cor. */
const TOM_LOGIN: Record<string, StatusTone> = {
  logado: 'ok',
  recusado: 'bad',
  impedido: 'warn',
  inconclusivo: 'info',
  dados_pendentes: 'warn',
  erro: 'bad',
  nao_testado: 'neutral',
};

/** O `table { min-width: 865px }` legado de globals.css não vale para as tabelas do kit. */
const TABELA_AJUSTADA = '[&_table]:min-w-0 [&_td]:whitespace-normal [&_th]:whitespace-normal';

function dataCurta(valor: string | null) {
  if (!valor) return '—';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return '—';
  return data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function rotuloSituacao(id: string) {
  return SITUACOES.find((s) => s.id === id)?.label ?? id;
}

function rascunhoDe(item: Acesso): Rascunho {
  return {
    cliente: item.cliente,
    url: item.url,
    codigoEmpresa: item.codigoEmpresa,
    usuario: item.usuario,
    senha: item.senha,
    ativo: item.ativo,
  };
}

function normaliza(valor: string) {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function PortaisPage() {
  const [urls, setUrls] = useState<PortalUrl[]>([]);
  const [todos, setTodos] = useState<Acesso[] | null>(null);
  const compacta = useCompactViewport();
  /* Filtros, busca e ordenação ficam na URL: o link reproduz a visão (replace, sem encher o histórico). */
  const [filtros, setFiltros] = useUrlParams(['q', 'portal', 'situacao'] as const);
  const busca = filtros.q;
  const filtroUrl = filtros.portal;
  const filtroSituacao = filtros.situacao;
  const setBusca = (valor: string) => setFiltros({ q: valor });
  const setFiltroUrl = (valor: string) => setFiltros({ portal: valor });
  const setFiltroSituacao = (valor: string) => setFiltros({ situacao: valor });
  const [sort, setSort] = useUrlSort('ord', compacta ? ['acesso', 'login'] : ['cliente', 'portal', 'usuario', 'login']);
  const [erro, setErro] = useState('');
  const [erroCarga, setErroCarga] = useState('');
  const [editando, setEditando] = useState<Acesso | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [historico, setHistorico] = useState<{ acesso: Acesso; itens: HistoricoItem[] } | null>(null);
  const [verSenha, setVerSenha] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    setErroCarga('');
    try {
      const [lista, portais] = await Promise.all([
        portaisCall<Acesso[]>('acessos.listar', {}),
        portaisCall<PortalUrl[]>('urls.listar'),
      ]);
      setTodos(lista);
      setUrls(portais);
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Não foi possível carregar os acessos.');
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const urlNome = useMemo(() => new Map(urls.map((u) => [u.id, u.nome])), [urls]);

  const contagem = useMemo(() => {
    const base: Record<string, number> = {};
    for (const item of todos ?? []) base[item.situacaoLogin] = (base[item.situacaoLogin] ?? 0) + 1;
    return base;
  }, [todos]);

  const total = todos?.length ?? 0;
  const confirmados = contagem.logado ?? 0;
  const naoTestados = contagem.nao_testado ?? 0;
  const alertas = total - confirmados - naoTestados;
  const pct = (n: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : '0%');

  const lista = useMemo(() => {
    if (!todos) return [];
    const termo = normaliza(busca.trim());
    return todos.filter((item) => {
      if (filtroUrl === 'sem_url' && item.urlId) return false;
      if (filtroUrl && filtroUrl !== 'sem_url' && item.urlId !== filtroUrl) return false;
      if (filtroSituacao === 'pendencia' && !PENDENTES.has(item.situacaoLogin)) return false;
      if (filtroSituacao && filtroSituacao !== 'pendencia' && item.situacaoLogin !== filtroSituacao) return false;
      if (!termo) return true;
      const alvo = normaliza(
        [item.cliente, item.usuario, item.codigoEmpresa, item.urlId ? urlNome.get(item.urlId) ?? '' : ''].join(' '),
      );
      return alvo.includes(termo);
    });
  }, [todos, busca, filtroUrl, filtroSituacao, urlNome]);

  const temFiltro = Boolean(busca.trim() || filtroUrl || filtroSituacao);
  function limparFiltros() {
    setFiltros({ q: '', portal: '', situacao: '' });
  }

  function fecharEdicao() {
    setEditando(null);
    setRascunho(null);
  }

  async function enviarGalt() {
    setEnviando(true);
    setErro('');
    try {
      const r = await portaisCall<{ enviados: number }>('acessos.enviar_galt', {});
      avisarFeito(
        `${r.enviados} ${r.enviados === 1 ? 'pendência enviada' : 'pendências enviadas'} para o Galt.`,
        'O resultado volta no status de cada acesso e nos Logs.',
      );
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar as pendências.');
    } finally {
      setEnviando(false);
    }
  }

  async function pedirTeste(item: Acesso) {
    setOcupado(true);
    setErro('');
    try {
      await portaisCall('acessos.testar', { id: item.id });
      avisarFeito(`Teste solicitado para ${item.cliente || item.usuario || 'o acesso'}.`);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível pedir o teste.');
    } finally {
      setOcupado(false);
    }
  }

  async function salvar() {
    if (!editando || !rascunho) return;
    setOcupado(true);
    setErro('');
    try {
      await portaisCall('acessos.salvar', { id: editando.id, versao: editando.versao, ...rascunho });
      fecharEdicao();
      avisarFeito('Acesso salvo.', 'Se a senha ou o usuário mudou, o próximo login valida a credencial.');
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setOcupado(false);
    }
  }

  async function abrirHistorico(item: Acesso) {
    setOcupado(true);
    setErro('');
    try {
      const itens = await portaisCall<HistoricoItem[]>('acessos.historico', { id: item.id });
      setHistorico({ acesso: item, itens });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir o histórico.');
    } finally {
      setOcupado(false);
    }
  }

  function abrirEdicao(a: Acesso) {
    setEditando(a);
    setRascunho(rascunhoDe(a));
    setHistorico(null);
  }

  const celulaSenha = (a: Acesso) => (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">{verSenha === a.id ? a.senha : '••••••'}</code>
      <Button
        type="button"
        variant="link"
        className="h-auto min-h-0 border-0 bg-transparent p-0 text-xs font-medium"
        onClick={() => setVerSenha(verSenha === a.id ? null : a.id)}
      >
        {verSenha === a.id ? 'ocultar' : 'ver'}
      </Button>
    </span>
  );

  const celulaLogin = (a: Acesso) => (
    <div className="grid justify-items-start gap-1 [overflow-wrap:anywhere]">
      <StatusBadge tone={TOM_LOGIN[a.situacaoLogin] ?? 'neutral'} dot className="max-w-full whitespace-normal text-left">
        {rotuloSituacao(a.situacaoLogin)}
      </StatusBadge>
      {a.detalheLogin && <span className="text-xs text-muted-foreground">{a.detalheLogin}</span>}
      {a.testePedidoEm && (
        <span className="text-[11px] text-muted-foreground">teste pedido {dataCurta(a.testePedidoEm)}</span>
      )}
      {a.testadoEm && <span className="text-[11px] text-muted-foreground">testado {dataCurta(a.testadoEm)}</span>}
    </div>
  );

  const colunasDesktop: DataTableColumn<Acesso>[] = [
    {
      id: 'cliente',
      header: 'Cliente',
      kind: 'text',
      value: (a) => a.cliente,
      cell: (a) => (
        <div className={cn('grid gap-1', !a.ativo && 'text-muted-foreground')}>
          <span className="break-words font-medium">{a.cliente || '—'}</span>
          {!a.ativo && (
            <StatusBadge tone="neutral" className="justify-self-start">
              inativo
            </StatusBadge>
          )}
        </div>
      ),
    },
    {
      id: 'portal',
      header: 'Portal',
      kind: 'text',
      value: (a) => (a.urlId ? `${a.urlId} ${urlNome.get(a.urlId) ?? ''}`.trim() : ''),
      cell: (a) =>
        a.urlId ? (
          <span className="block break-words" title={`${a.urlId} ${urlNome.get(a.urlId) ?? ''} · ${a.url}`}>
            <b className="font-semibold text-foreground">{a.urlId}</b> {urlNome.get(a.urlId) ?? ''}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">sem portal</span>
        ),
    },
    {
      id: 'usuario',
      header: 'Usuário / código',
      kind: 'text',
      value: (a) => [a.usuario, a.codigoEmpresa].filter(Boolean).join(' '),
      cell: (a) => (
        <div className="grid gap-0.5 break-words">
          <span>{a.usuario || '—'}</span>
          {a.codigoEmpresa && <span className="text-xs text-muted-foreground">cód. {a.codigoEmpresa}</span>}
        </div>
      ),
    },
    { id: 'senha', header: 'Senha', kind: 'text', cell: celulaSenha },
    {
      id: 'login',
      header: 'Login',
      kind: 'badge',
      value: (a) => rotuloSituacao(a.situacaoLogin),
      cell: celulaLogin,
    },
    {
      id: 'acoes',
      header: 'Ações',
      kind: 'actions',
      cell: (a) => (
        <div className="flex flex-nowrap justify-end gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2 text-xs"
            disabled={ocupado}
            onClick={() => abrirEdicao(a)}
          >
            Editar
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2 text-xs"
            disabled={ocupado}
            onClick={() => void abrirHistorico(a)}
          >
            Histórico
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2 text-xs"
            title="Pedir teste de login deste acesso"
            disabled={ocupado}
            onClick={() => void pedirTeste(a)}
          >
            Testar
          </Button>
        </div>
      ),
    },
  ];

  const colunasCelular: DataTableColumn<Acesso>[] = [
    {
      id: 'acesso',
      header: 'Cliente e acesso',
      kind: 'text',
      value: (a) => a.cliente,
      cell: (a) => (
        <div className={cn('grid gap-1 [overflow-wrap:anywhere]', !a.ativo && 'text-muted-foreground')}>
          <span className="font-medium">{a.cliente || '—'}</span>
          {!a.ativo && (
            <StatusBadge tone="neutral" className="justify-self-start">
              inativo
            </StatusBadge>
          )}
          <span className="text-xs text-muted-foreground">
            {a.urlId ? `${a.urlId} ${urlNome.get(a.urlId) ?? ''}` : 'sem portal'}
          </span>
          <span className="text-xs">{a.usuario || '—'}</span>
          {a.codigoEmpresa && <span className="text-xs text-muted-foreground">cód. {a.codigoEmpresa}</span>}
          {celulaSenha(a)}
        </div>
      ),
    },
    {
      id: 'login',
      header: 'Login',
      kind: 'badge',
      width: 132,
      value: (a) => rotuloSituacao(a.situacaoLogin),
      cell: celulaLogin,
    },
    {
      id: 'acoes',
      header: <span className="sr-only">Ações</span>,
      kind: 'actions',
      width: 56,
      cell: (a) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label={`Ações de ${a.cliente || a.usuario || 'acesso'}`}
            >
              <MoreVertical className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={ocupado} onSelect={() => abrirEdicao(a)}>
              Editar
            </DropdownMenuItem>
            <DropdownMenuItem disabled={ocupado} onSelect={() => void abrirHistorico(a)}>
              Histórico
            </DropdownMenuItem>
            <DropdownMenuItem disabled={ocupado} onSelect={() => void pedirTeste(a)}>
              Testar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const colunas = compacta ? colunasCelular : colunasDesktop;


  const colunasHistorico: DataTableColumn<HistoricoItem>[] = [
    {
      id: 'quando',
      header: 'Quando',
      kind: 'date',
      value: (h) => h.em,
      cell: (h) => <span className="whitespace-nowrap tabular-nums">{dataCurta(h.em)}</span>,
    },
    {
      id: 'acao',
      header: 'Ação',
      kind: 'text',
      value: (h) => h.acao,
      cell: (h) => <span className="font-medium">{h.acao}</span>,
    },
    { id: 'origem', header: 'Origem', kind: 'text', value: (h) => h.origem, cell: (h) => h.origem },
    {
      id: 'detalhe',
      header: 'Detalhe',
      kind: 'text',
      value: (h) => [h.campos.join(', '), h.detalhe].filter(Boolean).join(' · '),
      cell: (h) => (
        <span className="break-words">
          {h.campos.join(', ')}
          {h.campos.length > 0 && h.detalhe ? ' · ' : ''}
          {h.detalhe}
        </span>
      ),
    },
  ];

  const carregando = todos === null && !erroCarga;

  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="portais-titulo">
      <PageHeader
        titleId="portais-titulo"
        kicker="Operação D-10 · credenciais"
        title="Acessos aos portais"
        description="Credenciais das operadoras usadas na conferência. Edição direto na plataforma; o login é validado pelo worker."
        actions={
          <Button
            type="button"
            disabled={enviando || total === 0 || confirmados === total}
            onClick={() => void enviarGalt()}
          >
            {enviando ? 'Enviando…' : 'Enviar pendências para o Galt'}
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Total de acessos" value={total} hint={`${urls.length} portais`} loading={carregando} />
        <KpiCard
          label="Login confirmado"
          value={confirmados}
          hint={`${pct(confirmados)} do total`}
          tone="ok"
          loading={carregando}
        />
        <KpiCard
          label="Com pendência"
          value={alertas}
          hint="recusa, bloqueio ou dado faltando"
          tone="warn"
          loading={carregando}
        />
        <KpiCard
          label="Não testados"
          value={naoTestados}
          hint={`${pct(naoTestados)} do total`}
          tone="info"
          loading={carregando}
        />
      </div>

      {total > 0 && (
        <div
          className="flex h-1.5 overflow-hidden rounded-full bg-[#e6ebee]"
          role="img"
          aria-label={`Cobertura: ${confirmados} confirmados, ${alertas} com pendência, ${naoTestados} não testados`}
        >
          <span className="block h-full bg-[#478603]" style={{ width: `${(confirmados / total) * 100}%` }} />
          <span className="block h-full bg-[#b07300]" style={{ width: `${(alertas / total) * 100}%` }} />
          <span className="block h-full bg-[#c3ccd3]" style={{ width: `${(naoTestados / total) * 100}%` }} />
        </div>
      )}

      {urls.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-label="Portais">
          {urls.map((u) => {
            const pctLogados = u.acessos > 0 ? Math.round((u.logados / u.acessos) * 100) : 0;
            const ativo = filtroUrl === u.id;
            return (
              <Button
                key={u.id}
                type="button"
                variant="outline"
                aria-pressed={ativo}
                title={u.operadora || u.nome}
                onClick={() => setFiltroUrl(ativo ? '' : u.id)}
                className={cn(
                  'h-auto min-h-0 min-w-0 flex-col items-stretch gap-1.5 whitespace-normal rounded-md px-2.5 py-2 text-left font-normal',
                  ativo && 'border-foreground bg-muted',
                )}
              >
                <span className="flex min-w-0 items-baseline gap-1.5">
                  <span className="shrink-0 text-[11px] font-bold text-foreground">{u.id}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{u.nome}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {u.logados}/{u.acessos}
                  </span>
                </span>
                <span className="block h-[3px] w-full overflow-hidden rounded-full bg-[#e8edf1]" aria-hidden="true">
                  <i className="block h-full bg-[#478603]" style={{ width: `${pctLogados}%` }} />
                </span>
              </Button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <Field label="Buscar" className="min-w-[200px] flex-1 basis-[260px]">
          <Input
            type="search"
            value={busca}
            placeholder="Cliente, usuário, código ou portal"
            className="h-9"
            onChange={(e) => setBusca(e.target.value)}
          />
        </Field>
        <Select
          value={filtroSituacao || 'todas'}
          onValueChange={(valor) => setFiltroSituacao(valor === 'todas' ? '' : valor)}
        >
         
          <Field label="Situação do login" className="w-full sm:w-[230px]">
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="todas">Todas</SelectItem>
            <SelectItem value="pendencia">Com pendência</SelectItem>
            {SITUACOES.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {temFiltro && (
          <Button type="button" variant="outline" className="h-9" onClick={limparFiltros}>
            Limpar filtros
          </Button>
        )}
      </div>

      {erro && <ErrorState title="Não foi possível concluir a ação" error={erro} />}

      {editando && rascunho && (
        <form
          className="grid min-w-0 gap-3 rounded-lg border border-border border-l-[3px] border-l-foreground bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="grid gap-0.5">
              <h2 className="text-base font-semibold text-foreground">Editar acesso</h2>
              <p className="text-xs text-muted-foreground">
                {editando.origemAba ? `${editando.origemAba} · linha ${editando.origemLinha}` : 'Cadastro manual'}
              </p>
            </div>
            <Button type="button" variant="ghost" size="sm" className="border-0" disabled={ocupado} onClick={fecharEdicao}>
              Fechar
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Cliente">
              <Input
                value={rascunho.cliente}
                maxLength={300}
                onChange={(e) => setRascunho({ ...rascunho, cliente: e.target.value })}
              />
            </Field>
            <Field label="URL de login">
              <Input
                value={rascunho.url}
                maxLength={2048}
                onChange={(e) => setRascunho({ ...rascunho, url: e.target.value })}
              />
            </Field>
            <Field label="Código da empresa">
              <Input
                value={rascunho.codigoEmpresa}
                maxLength={200}
                onChange={(e) => setRascunho({ ...rascunho, codigoEmpresa: e.target.value })}
              />
            </Field>
            <Field label="Usuário">
              <Input
                value={rascunho.usuario}
                maxLength={300}
                onChange={(e) => setRascunho({ ...rascunho, usuario: e.target.value })}
              />
            </Field>
            <Field label="Senha">
              <Input
                value={rascunho.senha}
                maxLength={300}
                onChange={(e) => setRascunho({ ...rascunho, senha: e.target.value })}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-normal text-foreground">
            <Checkbox
              checked={rascunho.ativo}
              onCheckedChange={(valor) => setRascunho({ ...rascunho, ativo: Boolean(valor) })}
            />
            Ativo (entra nas rodadas de login)
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="secondary" disabled={ocupado}>
              Salvar acesso
            </Button>
            <Button type="button" variant="outline" disabled={ocupado} onClick={fecharEdicao}>
              Cancelar
            </Button>
          </div>
        </form>
      )}

      {historico && (
        <div className="grid min-w-0 gap-2 rounded-lg border border-border border-l-[3px] border-l-foreground bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-base font-semibold text-foreground">
              Histórico · {historico.acesso.cliente || historico.acesso.usuario}
            </h2>
            <Button type="button" variant="ghost" size="sm" className="border-0" onClick={() => setHistorico(null)}>
              Fechar
            </Button>
          </div>
          <DataTable
            data={historico.itens}
            columns={colunasHistorico}
            rowId={(_, i) => String(i)}
            density="compact"
            densityToggle={false}
            pageSize={false}
            emptyTitle="Sem registros"
            emptyDescription="Nenhuma alteração registrada para este acesso."
            className={TABELA_AJUSTADA}
          />
        </div>
      )}

      <DataTable
        data={lista}
        columns={colunas}
        rowId={(a) => a.id}
        caption={`${lista.length} de ${total} acessos`}
        loading={carregando}
        error={erroCarga || undefined}
        onRetry={() => void carregar()}
        emptyTitle={temFiltro ? 'Nenhum acesso encontrado com esses filtros' : 'Nenhum acesso cadastrado'}
        emptyDescription={
          temFiltro
            ? 'Ajuste a busca ou o filtro de portal e situação.'
            : 'Os acessos aparecem aqui depois da importação da planilha ou do cadastro manual.'
        }
        emptyAction={
          temFiltro ? (
            <Button type="button" variant="outline" size="sm" onClick={limparFiltros}>
              Limpar filtros
            </Button>
          ) : undefined
        }
        exportCsv
        exportFileName="acessos-portais.csv"
        pageSize={false}
        sort={sort}
        onSortChange={setSort}
        footerNote={temFiltro ? 'filtro ativo' : undefined}
        className={TABELA_AJUSTADA}
      />
    </section>
  );
}
