/**
 * Kit executivo Tua — componentes padronizados sobre os primitivos de src/components/ui.
 * Regras de uso, paleta e checklist de tela nova: docs/ESTILO.md.
 *
 * Exemplo de uso:
 *
 * ```tsx
 * import { ConfirmDialog, DataTable, Field, KpiCard, PageHeader, StatusBadge, type DataTableColumn } from '@/components/tua';
 *
 * const colunas: DataTableColumn<Acesso>[] = [
 *   { id: 'cliente', header: 'Cliente', kind: 'text', value: (a) => a.cliente, cell: (a) => a.cliente },
 *   { id: 'portal', header: 'Portal', kind: 'text', value: (a) => a.portal, cell: (a) => a.portal },
 *   { id: 'situacao', header: 'Situação', kind: 'badge', cell: (a) => <StatusBadge tone="ok" dot>Login confirmado</StatusBadge> },
 *   { id: 'acoes', header: '', kind: 'actions', cell: (a) => <Button size="sm" variant="ghost">Abrir</Button> },
 * ];
 *
 * <PageHeader kicker="Operação D-10" title="Acessos aos portais" description="…" actions={<Button>Novo</Button>} />
 * <KpiCard label="Total de acessos" value={12} hint="8 portais" tone="ok" />
 * <Field label="E-mail" hint="pessoa@tuaseguros.com.br" error={erro}><Input /></Field>
 * <DataTable data={acessos} columns={colunas} searchable exportCsv pageSize={25} />
 * <ConfirmDialog open={aberto} onOpenChange={setAberto} title="Remover acesso?" onConfirm={remover} tone="destructive" />
 * ```
 */
export { AttentionList } from './AttentionList';
export type { AttentionItem } from './AttentionList';
export { AutopilotStatus } from './AutopilotStatus';
export { ConfirmDialog } from './ConfirmDialog';
export { DataTable } from './DataTable';
export type { DataTableColumn, DataTableColumnKind, DataTableProps, TableSort } from './DataTable';
export { EmptyState } from './EmptyState';
export { ErrorState } from './ErrorState';
export { Field } from './Field';
export { Inspector } from './Inspector';
export type { FieldProps } from './Field';
export { KanbanBoard } from './KanbanBoard';
export type { KanbanColumnDef } from './KanbanBoard';
export { Kbd } from './Kbd';
export { KpiCard } from './KpiCard';
export { avisarErro, avisarFeito, avisarInfo } from './notify';
export { PageHeader } from './PageHeader';
export { PageSkeleton } from './PageSkeleton';
export { StatusBadge } from './StatusBadge';
export { Timeline } from './Timeline';
export type { TimelineEntry } from './Timeline';
export { useCompactViewport } from './useCompactViewport';
export { sortParaTexto, useUrlParam, useUrlParams, useUrlSort } from './useUrlState';
export type { StatusTone } from './StatusBadge';
