import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import type { StatusTone } from './StatusBadge';
import { useCompactViewport } from './useCompactViewport';

export type KanbanColumnDef = {
  id: string;
  title: string;
  /** Rótulo curto das abas no celular (padrão: title). */
  shortTitle?: string;
  tone?: StatusTone;
  /** Texto do vazio da coluna. */
  empty?: ReactNode;
};

type Props<T> = {
  columns: KanbanColumnDef[];
  items: T[];
  columnId: (item: T) => string;
  cardKey: (item: T) => string | number;
  renderCard: (item: T) => ReactNode;
  onItemClick?: (item: T) => void;
  /** Cartões por coluna antes de "Mostrar mais" (padrão 12). */
  pageSize?: number;
  label?: string;
  className?: string;
};

const DOT: Record<StatusTone, string> = {
  ok: 'bg-[#478603]',
  warn: 'bg-[#a86a00]',
  bad: 'bg-[#b3392f]',
  neutral: 'bg-[#1a1d21]',
  info: 'bg-[#7c8794]',
};

type ListaProps<T> = {
  col: KanbanColumnDef;
  lista: T[];
  cardKey: (item: T) => string | number;
  renderCard: (item: T) => ReactNode;
  onItemClick?: (item: T) => void;
  pageSize: number;
  tituloId?: string;
};

function ColunaLista<T>({ col, lista, cardKey, renderCard, onItemClick, pageSize, tituloId }: ListaProps<T>) {
  const [visiveis, setVisiveis] = useState(pageSize);
  const mostrados = lista.slice(0, visiveis);
  const restantes = lista.length - mostrados.length;
  return (
    <div className="grid gap-2">
      {lista.length === 0 && (
        <p className="rounded-md border border-dashed border-border px-2.5 py-4 text-xs text-muted-foreground">
          {col.empty ?? 'Nada por aqui.'}
        </p>
      )}
      {mostrados.length > 0 && (
        <ol aria-labelledby={tituloId} className="grid gap-2">
          {mostrados.map((item) => (
            <li key={cardKey(item)}>
              {onItemClick ? (
                <button
                  type="button"
                  onClick={() => onItemClick(item)}
                  className="w-full rounded-md border border-border bg-card p-2.5 text-left shadow-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {renderCard(item)}
                </button>
              ) : (
                <div className="rounded-md border border-border bg-card p-2.5 shadow-sm">{renderCard(item)}</div>
              )}
            </li>
          ))}
        </ol>
      )}
      {restantes > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 border-0 text-xs"
          onClick={() => setVisiveis((n) => n + pageSize)}
        >
          Mostrar mais {Math.min(restantes, pageSize)} de {lista.length}
        </Button>
      )}
    </div>
  );
}

/**
 * Quadro em colunas do kit (kanban): contadores nos títulos, cartões clicáveis e,
 * no celular, abas com as mesmas colunas. Use quando o estado de cada item indica
 * em que etapa do fluxo ele está.
 *
 * @example
 * <KanbanBoard columns={[{ id: 'pendente', title: 'Pendente', tone: 'warn' }, { id: 'ok', title: 'Concluído', tone: 'ok' }]}
 *   items={itens} columnId={(i) => i.coluna} cardKey={(i) => i.id} renderCard={(i) => <Card item={i} />} onItemClick={abrir} />
 */
export function KanbanBoard<T>({
  columns,
  items,
  columnId,
  cardKey,
  renderCard,
  onItemClick,
  pageSize = 12,
  label = 'Quadro por etapa',
  className,
}: Props<T>) {
  const compacta = useCompactViewport();
  const baseId = useId();
  const porColuna = new Map<string, T[]>();
  for (const col of columns) porColuna.set(col.id, []);
  for (const item of items) {
    const alvo = porColuna.get(columnId(item));
    if (alvo) alvo.push(item);
  }

  if (compacta) {
    return (
      <div className={cn('grid min-w-0 gap-3', className)}>
        <Tabs defaultValue={columns[0]?.id}>
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1.5 bg-transparent p-0" aria-label={label}>
            {columns.map((col) => (
              <TabsTrigger
                key={col.id}
                value={col.id}
                className="h-auto justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-2 text-xs font-semibold text-muted-foreground data-[state=active]:border-foreground data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:shadow-none"
              >
                <span className="truncate">{col.shortTitle ?? col.title}</span>
                <span className="tabular-nums">{porColuna.get(col.id)?.length ?? 0}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          {columns.map((col) => {
            const lista = porColuna.get(col.id) ?? [];
            const tituloId = `${baseId}-${col.id}`;
            return (
              <TabsContent key={col.id} value={col.id} className="mt-2">
                <h3 id={tituloId} className="sr-only">
                  {col.title}: {lista.length}
                </h3>
                <ColunaLista
                  col={col}
                  lista={lista}
                  cardKey={cardKey}
                  renderCard={renderCard}
                  onItemClick={onItemClick}
                  pageSize={pageSize}
                  tituloId={tituloId}
                />
              </TabsContent>
            );
          })}
        </Tabs>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={label}
      className={cn('grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-4', className)}
    >
      {columns.map((col) => {
        const lista = porColuna.get(col.id) ?? [];
        const tituloId = `${baseId}-${col.id}`;
        return (
          <section
            key={col.id}
            aria-labelledby={tituloId}
            className="grid min-w-0 gap-2 rounded-lg border border-border bg-muted/40 p-2"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <h3 id={tituloId} className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
                <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', DOT[col.tone ?? 'neutral'])} />
                <span className="truncate">{col.title}</span>
              </h3>
              <span className="rounded-full bg-card px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
                {lista.length}
              </span>
            </div>
            <ColunaLista
              col={col}
              lista={lista}
              cardKey={cardKey}
              renderCard={renderCard}
              onItemClick={onItemClick}
              pageSize={pageSize}
              tituloId={tituloId}
            />
          </section>
        );
      })}
    </div>
  );
}
