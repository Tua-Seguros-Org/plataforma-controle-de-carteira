import { useCallback, useEffect, useMemo, useState } from 'react';
import { portaisCall } from '@/features/portais/api';
import {
  DataTable,
  ErrorState,
  Field,
  PageHeader,
  StatusBadge,
  useCompactViewport,
  useUrlParams,
  useUrlSort,
  type DataTableColumn,
  type StatusTone,
} from '@/components/tua';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Evento = {
  em: string;
  origem: string;
  acao: string;
  campos: string[];
  detalhe: string;
  ator: string | null;
  cliente: string;
  usuario: string;
  urlId: string | null;
  portal: string | null;
  situacao: string;
};

type Tom = 'ok' | 'alerta' | 'erro' | 'info';

const TOM: Record<Tom, StatusTone> = { ok: 'ok', alerta: 'warn', erro: 'bad', info: 'info' };

/** O `table { min-width: 865px }` legado de globals.css não vale para as tabelas do kit. */
const TABELA_AJUSTADA = '[&_table]:min-w-0 [&_td]:whitespace-normal [&_th]:whitespace-normal';

function horaEvento(valor: string) {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return valor;
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
}

function lerResultado(detalhe: string): { resultado: string; motivo: string } {
  const [primeiro, ...resto] = (detalhe || '').split(':');
  return { resultado: (primeiro || '').trim(), motivo: resto.join(':').trim() };
}

function descrever(e: Evento): { texto: string; detalhe: string; tom: Tom; rotulo: string } {
  const perfil = e.usuario ? `perfil ${e.usuario}` : 'perfil sem usuário';
  const onde = [e.portal, e.cliente].filter(Boolean).join(' · ');
  if (e.acao === 'resultado_login') {
    const { resultado, motivo } = lerResultado(e.detalhe);
    const base = `${perfil}${onde ? ` — ${onde}` : ''}`;
    if (resultado === 'logado') return { texto: `Logou no ${base}`, detalhe: motivo, tom: 'ok', rotulo: 'login' };
    if (resultado === 'recusado')
      return { texto: `Não logou no ${base}: credencial desatualizada (senha/usuário recusados pelo portal)`, detalhe: motivo, tom: 'erro', rotulo: 'login' };
    if (resultado === 'impedido')
      return { texto: `Não logou no ${base}: portal bloqueou (impedido)`, detalhe: motivo, tom: 'alerta', rotulo: 'login' };
    if (resultado === 'dados_pendentes')
      return { texto: `Não logou no ${base}: faltam dados`, detalhe: motivo, tom: 'alerta', rotulo: 'login' };
    if (resultado === 'erro')
      return { texto: `Falha ao logar no ${base}`, detalhe: motivo, tom: 'erro', rotulo: 'login' };
    return { texto: `Sem confirmação de login no ${base}`, detalhe: motivo, tom: 'info', rotulo: 'login' };
  }
  if (e.acao === 'editar')
    return {
      texto: `${e.ator ?? 'plataforma'} editou o ${perfil}${e.campos?.length ? ` (${e.campos.join(', ')})` : ''}`,
      detalhe: onde,
      tom: 'info',
      rotulo: 'edição',
    };
  if (e.acao === 'criar')
    return { texto: `${e.ator ?? 'plataforma'} criou o acesso do ${perfil}`, detalhe: onde, tom: 'info', rotulo: 'edição' };
  if (e.acao === 'pedir_teste')
    return { texto: `${e.ator ?? 'plataforma'} pediu teste para o ${perfil}`, detalhe: onde, tom: 'info', rotulo: 'edição' };
  if (e.acao === 'importar')
    return { texto: `Acesso importado da planilha: ${perfil}`, detalhe: onde, tom: 'info', rotulo: 'sistema' };
  return { texto: e.acao, detalhe: e.detalhe, tom: 'info', rotulo: e.origem };
}

const TIPOS = [
  { id: 'login', label: 'Login' },
  { id: 'edicao', label: 'Edições e pedidos' },
  { id: 'sistema', label: 'Importação' },
  { id: 'tudo', label: 'Tudo' },
] as const;

type Linha = Evento & { texto: string; detalhe: string; tom: Tom; rotulo: string };

export function LogsPage() {
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [erro, setErro] = useState('');
  const compacta = useCompactViewport();
  /* Tipo, busca e ordenação na URL: o link reproduz a visão. */
  const [filtros, setFiltros] = useUrlParams(['tipo', 'q'] as const);
  const tipo = TIPOS.some((t) => t.id === filtros.tipo) ? filtros.tipo : 'login';
  const setTipo = (valor: string) => setFiltros({ tipo: valor === 'login' ? '' : valor });
  const busca = filtros.q;
  const setBusca = (valor: string) => setFiltros({ q: valor });
  const [sort, setSort] = useUrlSort('ord', compacta ? ['evento'] : ['quando', 'tipo', 'evento']);

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const lista = await portaisCall<Evento[]>('eventos', {
        tipo: tipo === 'tudo' ? undefined : tipo || undefined,
        busca: busca.trim() || undefined,
        limite: 300,
      });
      setEventos(lista);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os logs.');
    }
  }, [tipo, busca]);

  useEffect(() => {
    const t = window.setTimeout(() => void carregar(), 250);
    return () => window.clearTimeout(t);
  }, [carregar]);

  const linhas = useMemo<Linha[]>(
    () => (eventos ?? []).map((e) => ({ ...e, ...descrever(e) })),
    [eventos],
  );

  const celulaEvento = (l: Linha) => (
    <div className="grid gap-0.5 [overflow-wrap:anywhere]">
      <span className="text-foreground">{l.texto}</span>
      {l.detalhe && <span className="text-xs text-muted-foreground">{l.detalhe}</span>}
    </div>
  );

  const celulaTipo = (l: Linha) => (
    <StatusBadge tone={TOM[l.tom] ?? 'info'} dot>
      {l.rotulo}
    </StatusBadge>
  );

  const colunasDesktop: DataTableColumn<Linha>[] = [
    {
      id: 'quando',
      header: 'Quando',
      kind: 'date',
      value: (l) => l.em,
      cell: (l) => <span className="whitespace-nowrap tabular-nums">{horaEvento(l.em)}</span>,
    },
    {
      id: 'tipo',
      header: 'Tipo',
      kind: 'badge',
      value: (l) => l.rotulo,
      cell: celulaTipo,
    },
    {
      id: 'evento',
      header: 'Evento',
      kind: 'text',
      value: (l) => l.texto,
      cell: celulaEvento,
    },
  ];

  const colunasCelular: DataTableColumn<Linha>[] = [
    {
      id: 'evento',
      header: 'Evento',
      kind: 'text',
      value: (l) => l.texto,
      cell: (l) => (
        <div className="grid gap-1 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center gap-1.5">
            {celulaTipo(l)}
            <span className="text-[11px] text-muted-foreground tabular-nums">{horaEvento(l.em)}</span>
          </div>
          {celulaEvento(l)}
        </div>
      ),
    },
  ];

  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="logs-titulo">
      <PageHeader
        titleId="logs-titulo"
        kicker="Atividade · acessos aos portais"
        title="Logs da aplicação"
        description="O que aconteceu na plataforma: quem logou em qual perfil, o que foi editado e o que entrou por importação."
      />

      <div className="flex flex-wrap items-end gap-3">
        <Select value={tipo} onValueChange={setTipo}>
          <Field label="Tipo" className="w-full sm:w-[220px]">
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
          </Field>
          <SelectContent>
            {TIPOS.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Field label="Buscar" className="min-w-[200px] flex-1 basis-[260px]">
          <Input
            type="search"
            placeholder="Perfil, portal ou cliente"
            value={busca}
            className="h-9"
            onChange={(ev) => setBusca(ev.target.value)}
          />
        </Field>
      </div>

      {erro && <ErrorState error={erro} onRetry={() => void carregar()} />}

      <DataTable
        data={linhas}
        columns={compacta ? colunasCelular : colunasDesktop}
        rowId={(l, i) => `${l.em}-${i}`}
        loading={eventos === null && !erro}
        emptyTitle="Nenhum evento encontrado nesse filtro"
        emptyDescription="Troque o tipo de evento ou limpe a busca para ver mais registros."
        pageSize={25}
        sort={sort}
        onSortChange={setSort}
        exportCsv
        exportFileName="logs-portais.csv"
        footerNote="últimos 300 eventos"
        className={TABELA_AJUSTADA}
      />
    </section>
  );
}
