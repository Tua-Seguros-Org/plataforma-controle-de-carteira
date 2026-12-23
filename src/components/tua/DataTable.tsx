import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  columnFilteringFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  flexRender,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Download,
  Rows3,
  Rows4,
  Search,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';

/**
 * Tipos de coluna do kit: texto, número (alinhado à direita), data, selo e ações.
 * O tipo define o alinhamento e a ordenação padrão; o conteúdo vem de `cell`.
 */
export type DataTableColumnKind = 'text' | 'number' | 'date' | 'badge' | 'actions';

export type DataTableColumn<T> = {
  /** Identificador único da coluna. */
  id: string;
  /** Título da coluna. */
  header: ReactNode;
  /** Conteúdo de cada célula. */
  cell: (row: T) => ReactNode;
  /** Valor para ordenar, buscar e exportar. Sem ele, a coluna não ordena nem exporta. */
  value?: (row: T) => string | number | Date | null | undefined;
  /** Padrão: text. number alinha à direita; actions alinha à direita e não busca. */
  kind?: DataTableColumnKind;
  /** Sobrescreve a possibilidade de ordenar (padrão: quando existe `value`). */
  sortable?: boolean;
  /** Sobrescreve o alinhamento padrão do tipo. */
  align?: 'left' | 'center' | 'right';
  alignHeader?: 'left' | 'center' | 'right';
  width?: number | string;
  /** Inclui a coluna no CSV; padrão: true quando existe `value` e kind não é actions. */
  csv?: boolean;
  /** Rótulo no CSV quando o header não é texto. */
  csvHeader?: string;
};

/** Ordenação da tabela: coluna e direção. Usada também na URL (ver useUrlSort). */
export type TableSort = { id: string; desc: boolean };

export type DataTableProps<T> = {
  data: T[];
  columns: DataTableColumn<T>[];
  /** Identificador estável da linha (padrão: índice). */
  rowId?: (row: T, index: number) => string;
  caption?: string;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: ReactNode;
  emptyAction?: ReactNode;
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Densidade fixa. Sem ela, vale a última escolhida na barra (persistida no navegador). */
  density?: 'comfortable' | 'compact';
  /** Mostra o botão de densidade (padrão true). */
  densityToggle?: boolean;
  /** Ordenação controlada (ex.: vinda da URL). Sem `onSortChange`, a tabela guarda a sua. */
  sort?: TableSort | null;
  /** Recebe a nova ordenação quando controlada; `null` limpa. */
  onSortChange?: (sort: TableSort | null) => void;
  selectable?: boolean;
  /** Recebe as linhas selecionadas quando a seleção muda. */
  onSelectionChange?: (rows: T[]) => void;
  /** Linhas por página. Padrão 25. `false` mostra todas e virtualiza acima de 200. */
  pageSize?: number | false;
  /** Acima deste total sem paginação, usa scroll virtual. Padrão 200. */
  virtualizeThreshold?: number;
  exportCsv?: boolean;
  exportFileName?: string;
  onRowClick?: (row: T) => void;
  /** Ações extras no lado direito da barra de ferramentas. */
  toolbar?: ReactNode;
  footerNote?: ReactNode;
  className?: string;
};

const tableFeatureSet = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  filterFns: { includesString: filterFn_includesString },
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
    datetime: sortFn_datetime,
    text: sortFn_text,
  },
});

const ALIGN: Record<string, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

const DENSITY = {
  comfortable: { cell: 'px-3 py-3 text-[13px]', head: 'h-10 px-3', row: 'h-[52px]' },
  compact: { cell: 'px-3 py-1.5 text-xs', head: 'h-9 px-3', row: 'h-[38px]' },
};

/** Densidade escolhida pela pessoa fica salva no navegador (estado de exibição). */
const DENSITY_KEY = 'tua.tabela.densidade';

function densidadeSalva(): 'comfortable' | 'compact' | null {
  try {
    const valor = window.localStorage.getItem(DENSITY_KEY);
    return valor === 'compact' || valor === 'comfortable' ? valor : null;
  } catch {
    return null;
  }
}

/** Padrão adaptativo: compacta em telas médias/grandes (>= 768 px), confortável no celular. */
function densidadePadrao(): 'comfortable' | 'compact' {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'comfortable';
  return window.matchMedia('(min-width: 768px)').matches ? 'compact' : 'comfortable';
}

function salvarDensidade(valor: 'comfortable' | 'compact') {
  try {
    window.localStorage.setItem(DENSITY_KEY, valor);
  } catch {
    /* estado de exibição: se o navegador bloquear o localStorage, segue sem persistir */
  }
}

function alinhamento<T>(c: DataTableColumn<T>) {
  const kind = c.kind ?? 'text';
  if (kind === 'number' || kind === 'actions') return c.align ?? 'right';
  return c.align ?? 'left';
}

function headerTexto<T>(c: DataTableColumn<T>) {
  if (c.csvHeader) return c.csvHeader;
  if (typeof c.header === 'string' || typeof c.header === 'number') return String(c.header);
  return c.id;
}

function csvValor(v: unknown) {
  if (v == null) return '';
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    return v.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }
  if (typeof v === 'number') {
    return Number.isInteger(v) ? String(v) : v.toLocaleString('pt-BR');
  }
  return String(v);
}

function csvCelula(texto: string) {
  return /[";\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/**
 * Tabela padronizada do kit executivo: colunas tipadas, ordenação por clique com
 * aria-sort, busca, densidade, seleção opcional, estados de vazio/carregando/erro,
 * exportação CSV e paginação ou scroll virtual acima de ~200 linhas.
 *
 * @example
 * const colunas: DataTableColumn<Pessoa>[] = [
 *   { id: 'nome', header: 'Nome', kind: 'text', value: (r) => r.nome, cell: (r) => r.nome },
 *   { id: 'idade', header: 'Idade', kind: 'number', value: (r) => r.idade, cell: (r) => r.idade },
 *   { id: 'status', header: 'Status', kind: 'badge', cell: (r) => <StatusBadge tone={r.ok ? 'ok' : 'warn'}>{r.status}</StatusBadge> },
 *   { id: 'acoes', header: '', kind: 'actions', cell: (r) => <Button size="sm" variant="ghost" onClick={() => abrir(r)}>Abrir</Button> },
 * ];
 * <DataTable data={pessoas} columns={colunas} searchable exportCsv pageSize={25} />
 */
export function DataTable<T>({
  data,
  columns,
  rowId,
  caption,
  loading = false,
  error,
  onRetry,
  emptyTitle = 'Nenhum registro encontrado',
  emptyDescription,
  emptyAction,
  searchable = false,
  searchPlaceholder = 'Buscar…',
  density: densityInicial,
  densityToggle = true,
  sort,
  onSortChange,
  selectable = false,
  onSelectionChange,
  pageSize = 25,
  virtualizeThreshold = 200,
  exportCsv = false,
  exportFileName = 'exportacao.csv',
  onRowClick,
  toolbar,
  footerNote,
  className,
}: DataTableProps<T>) {
  const [density, setDensity] = useState<'comfortable' | 'compact'>(
    () => densityInicial ?? densidadeSalva() ?? densidadePadrao(),
  );
  const d = DENSITY[density];

  function mudarDensidade(valor: 'comfortable' | 'compact') {
    setDensity(valor);
    if (densityToggle) salvarDensidade(valor);
  }

  const controlada = sort !== undefined && Boolean(onSortChange);
  const sortId = sort?.id ?? '';
  const sortDesc = sort?.desc ?? false;
  const sorting = useMemo(() => (sortId ? [{ id: sortId, desc: sortDesc }] : []), [sortId, sortDesc]);

  const tableColumns = useMemo(
    () =>
      columns.map((c) => {
        const kind = c.kind ?? 'text';
        const podeOrdenar = c.sortable ?? (Boolean(c.value) && kind !== 'actions');
        return {
          id: c.id,
          header: () => <>{c.header}</>,
          accessorFn: (row: T) => (c.value ? c.value(row) : undefined),
          enableSorting: podeOrdenar,
          sortFn: (kind === 'number' ? 'basic' : kind === 'date' ? 'datetime' : 'alphanumeric') as
            | 'basic'
            | 'datetime'
            | 'alphanumeric',
          enableGlobalFilter: searchable && Boolean(c.value) && kind !== 'actions',
          cell: ({ row }: { row: { original: T } }) => c.cell(row.original),
        };
      }),
    [columns, searchable],
  );

  const table = useTable({
    features: tableFeatureSet,
    columns: tableColumns,
    data,
    getRowId: (original, index) => (rowId ? rowId(original, index) : String(index)),
    globalFilterFn: 'includesString',
    enableRowSelection: selectable,
    state: controlada ? { sorting } : undefined,
    onSortingChange: controlada
      ? (updater: unknown) => {
          const aplicar = typeof updater === 'function' ? (updater as (atual: unknown) => unknown)(sorting) : updater;
          const primeira = Array.isArray(aplicar)
            ? (aplicar[0] as { id?: unknown; desc?: unknown } | undefined)
            : undefined;
          onSortChange?.(primeira?.id ? { id: String(primeira.id), desc: Boolean(primeira.desc) } : null);
        }
      : undefined,
    initialState: {
      pagination: { pageIndex: 0, pageSize: pageSize === false ? Infinity : pageSize },
    },
  });

  const porPagina = pageSize === false ? Infinity : pageSize;
  const semPaginacao = pageSize === false;
  const totalOriginal = data.length;
  const linhasFiltradas = table.getPrePaginatedRowModel().rows;
  const totalFiltrado = linhasFiltradas.length;
  const paginacao = table.state.pagination;
  const totalPaginas = Number.isFinite(porPagina) ? Math.max(1, Math.ceil(totalFiltrado / porPagina)) : 1;
  const paginaAtual = Number.isFinite(porPagina) ? Math.min(paginacao.pageIndex, totalPaginas - 1) : 0;
  useEffect(() => {
    if (!Number.isFinite(porPagina)) return;
    if (paginacao.pageIndex > totalPaginas - 1) table.setPageIndex(totalPaginas - 1);
  }, [paginacao.pageIndex, porPagina, totalPaginas, table]);
  const linhas = table.getRowModel().rows;
  const virtualizar = semPaginacao && totalFiltrado > virtualizeThreshold;
  const inicio = totalFiltrado === 0 ? 0 : Number.isFinite(porPagina) ? paginaAtual * porPagina + 1 : 1;
  const fim = Number.isFinite(porPagina)
    ? Math.min(totalFiltrado, (paginaAtual + 1) * porPagina)
    : totalFiltrado;
  const resumo =
    totalOriginal !== totalFiltrado
      ? `${inicio}–${fim} de ${totalFiltrado} (filtrado de ${totalOriginal})`
      : `${inicio}–${fim} de ${totalOriginal}`;

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: virtualizar ? linhas.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => (density === 'compact' ? 38 : 52),
    overscan: 8,
    getItemKey: (index) => linhas[index]?.id ?? index,
  });

  const selecaoRef = useRef(onSelectionChange);
  selecaoRef.current = onSelectionChange;
  const selecaoAnterior = useRef(table.state.rowSelection);
  useEffect(() => {
    if (selecaoAnterior.current === table.state.rowSelection) return;
    selecaoAnterior.current = table.state.rowSelection;
    selecaoRef.current?.(table.getSelectedRowModel().rows.map((r) => r.original as T));
  }, [table, table.state.rowSelection]);

  const busca = String(table.state.globalFilter ?? '');

  const colunasCsv = columns.filter((c) => (c.csv ?? (Boolean(c.value) && (c.kind ?? 'text') !== 'actions')));
  const podeExportar = exportCsv && colunasCsv.length > 0;

  function baixarCsv() {
    const linhasExport = table.getPrePaginatedRowModel().rows;
    const cab = colunasCsv.map((c) => csvCelula(headerTexto(c))).join(';');
    const corpo = linhasExport.map((r) =>
      colunasCsv.map((c) => csvCelula(csvValor(c.value?.(r.original as T)))).join(';'),
    );
    const csv = [cab, ...corpo].join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName.endsWith('.csv') ? exportFileName : `${exportFileName}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const colunasTotais = columns.length + (selectable ? 1 : 0);
  const virtualItems = virtualizer.getVirtualItems();
  const paddingTop = virtualItems.length > 0 ? virtualItems[0].start : 0;
  const paddingBottom =
    virtualItems.length > 0 ? virtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end : 0;

  function celulaLinha(row: (typeof linhas)[number]) {
    const cells = row.getAllCells();
    return (
      <TableRow
        key={row.id}
        data-state={selectable && row.getIsSelected() ? 'selected' : undefined}
        className={cn('border-border/80', density === 'compact' ? 'h-[38px]' : '', onRowClick && 'cursor-pointer')}
        onClick={
          onRowClick
            ? (event) => {
                if ((event.target as HTMLElement).closest('button, a, input, [role="checkbox"]')) return;
                onRowClick(row.original as T);
              }
            : undefined
        }
      >
        {selectable && (
          <TableCell className={cn(d.cell, 'w-10 pr-0')}>
            <Checkbox
              checked={row.getIsSelected()}
              onCheckedChange={(valor) => row.toggleSelected(Boolean(valor))}
              aria-label={`Selecionar linha ${row.index + 1}`}
            />
          </TableCell>
        )}
        {cells.map((cell) => {
          const conf = columns.find((c) => c.id === cell.column.id);
          const align = conf ? alinhamento(conf) : 'left';
          const kind = conf?.kind ?? 'text';
          return (
            <TableCell
              key={cell.id}
              className={cn(
                d.cell,
                ALIGN[align],
                kind === 'number' && 'tabular-nums',
                kind === 'actions' && 'w-1 whitespace-nowrap',
              )}
              style={conf?.width ? { width: conf.width } : undefined}
            >
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </TableCell>
          );
        })}
      </TableRow>
    );
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-border bg-card shadow-[0_1px_2px_rgba(21,24,28,0.04)]',
        className,
      )}
    >
      {(searchable || densityToggle || podeExportar || toolbar || selectable) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {searchable && (
              <div className="relative w-full max-w-[300px] min-w-[180px]">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={busca}
                  onChange={(e) => table.setGlobalFilter(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="h-9 pl-8 pr-8 text-sm"
                />
                {busca && (
                  <button
                    type="button"
                    onClick={() => table.setGlobalFilter('')}
                    aria-label="Limpar busca"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
            {selectable && (
              <span className="text-xs text-muted-foreground" aria-live="polite">
                {table.getSelectedRowModel().rows.length} selecionada(s)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {toolbar}
            {podeExportar && (
              <Button type="button" variant="outline" size="sm" onClick={baixarCsv} disabled={totalFiltrado === 0}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Exportar CSV
              </Button>
            )}
            {densityToggle && (
              <div className="flex items-center rounded-md border border-border" role="group" aria-label="Densidade da tabela">
                <button
                  type="button"
                  onClick={() => mudarDensidade('comfortable')}
                  aria-pressed={density === 'comfortable'}
                  title="Densidade confortável"
                  className={cn(
                    'flex h-8 items-center gap-1 px-2 text-xs font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    density === 'comfortable' && 'bg-muted text-foreground',
                  )}
                >
                  <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">Confortável</span>
                </button>
                <button
                  type="button"
                  onClick={() => mudarDensidade('compact')}
                  aria-pressed={density === 'compact'}
                  title="Densidade compacta"
                  className={cn(
                    'flex h-8 items-center gap-1 px-2 text-xs font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    density === 'compact' && 'bg-muted text-foreground',
                  )}
                >
                  <Rows4 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">Compacta</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {error ? (
        <div className="p-4">
          <ErrorState error={error} onRetry={onRetry} />
        </div>
      ) : loading ? (
        <div className="divide-y divide-border" role="status" aria-busy="true">
          <span className="sr-only">Carregando tabela…</span>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              {selectable && <Skeleton className="h-4 w-4 shrink-0" />}
              {columns.map((c) => (
                <Skeleton
                  key={c.id}
                  className={cn(
                    'h-4 shrink-0',
                    c.kind === 'number' ? 'ml-auto w-16' : c.kind === 'actions' ? 'w-14' : 'w-28',
                  )}
                />
              ))}
            </div>
          ))}
        </div>
      ) : totalFiltrado === 0 ? (
        <div className="p-4">
          <EmptyState
            title={busca ? 'Nenhum resultado para a busca' : emptyTitle}
            description={busca ? `Nada encontrado para “${busca}”.` : emptyDescription}
            action={
              busca ? (
                <Button type="button" variant="outline" size="sm" onClick={() => table.setGlobalFilter('')}>
                  Limpar busca
                </Button>
              ) : (
                emptyAction
              )
            }
          />
        </div>
      ) : (
        <div ref={scrollRef} className={cn(virtualizar && 'max-h-[560px] overflow-auto')}>
          <Table className="text-sm">
            {caption && <TableCaption className="sr-only">{caption}</TableCaption>}
            <TableHeader className={cn(virtualizar && 'sticky top-0 z-10 bg-card')}>
              {table.getHeaderGroups().map((grupo) => (
                <TableRow key={grupo.id} className="border-border hover:bg-transparent">
                  {selectable && (
                    <TableHead className={cn(d.head, 'w-10 pr-0')}>
                      <Checkbox
                        checked={
                          table.getIsAllPageRowsSelected()
                            ? true
                            : table.getIsSomePageRowsSelected()
                              ? 'indeterminate'
                              : false
                        }
                        onCheckedChange={(valor) => table.toggleAllPageRowsSelected(Boolean(valor))}
                        aria-label="Selecionar todas as linhas da página"
                      />
                    </TableHead>
                  )}
                  {grupo.headers.map((header) => {
                    const conf = columns.find((c) => c.id === header.column.id);
                    const podeOrdenar = conf
                      ? (conf.sortable ?? (Boolean(conf.value) && (conf.kind ?? 'text') !== 'actions'))
                      : false;
                    const ordenado = header.column.getIsSorted();
                    const align = conf ? alinhamento(conf) : 'left';
                    const alinhamentoHeader = conf?.alignHeader ?? (conf?.kind === 'number' ? 'right' : align);
                    return (
                      <TableHead
                        key={header.id}
                        aria-sort={
                          podeOrdenar
                            ? ordenado === 'asc'
                              ? 'ascending'
                              : ordenado === 'desc'
                                ? 'descending'
                                : 'none'
                            : undefined
                        }
                        className={cn(
                          d.head,
                          'text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground',
                          ALIGN[alinhamentoHeader],
                        )}
                        style={conf?.width ? { width: conf.width } : undefined}
                      >
                        {header.isPlaceholder ? null : podeOrdenar ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className={cn(
                              'inline-flex items-center gap-1 rounded text-inherit hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              alinhamentoHeader === 'right' && 'flex-row-reverse',
                            )}
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            {ordenado === 'asc' ? (
                              <ArrowUp className="h-3 w-3" aria-hidden="true" />
                            ) : ordenado === 'desc' ? (
                              <ArrowDown className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <ChevronsUpDown className="h-3 w-3 opacity-50" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {virtualizar ? (
                <>
                  {paddingTop > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={colunasTotais} style={{ height: paddingTop, padding: 0, border: 0 }} />
                    </tr>
                  )}
                  {virtualItems.map((item) => {
                    const row = linhas[item.index];
                    return row ? celulaLinha(row) : null;
                  })}
                  {paddingBottom > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={colunasTotais} style={{ height: paddingBottom, padding: 0, border: 0 }} />
                    </tr>
                  )}
                </>
              ) : (
                linhas.map((row) => celulaLinha(row))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {!error && !loading && totalFiltrado > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
          <span>
            {resumo}
            {footerNote ? <span className="ml-2">{footerNote}</span> : null}
          </span>
          {!semPaginacao && totalPaginas > 1 && (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2"
                onClick={() => table.setPageIndex((p) => Math.max(0, p - 1))}
                disabled={paginaAtual <= 0}
                aria-label="Página anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <span className="tabular-nums" aria-live="polite">
                Página {paginaAtual + 1} de {totalPaginas}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2"
                onClick={() => table.setPageIndex((p) => Math.min(totalPaginas - 1, p + 1))}
                disabled={paginaAtual >= totalPaginas - 1}
                aria-label="Próxima página"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          )}
          {virtualizar && <span className="text-[11px]">rolagem virtual · {linhas.length} linhas</span>}
        </div>
      )}
    </div>
  );
}
