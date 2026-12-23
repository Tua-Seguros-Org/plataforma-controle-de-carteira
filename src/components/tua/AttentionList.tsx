import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { StatusTone } from './StatusBadge';

export type AttentionItem = {
  key: string;
  /** Número em destaque (contagem derivada dos dados). */
  count?: number;
  title: string;
  /** Uma frase do porquê. */
  reason: ReactNode;
  tone?: StatusTone;
  /** Uma ação que leva à visão já filtrada. */
  action: { label: string; to?: string; onClick?: () => void };
};

const ACCENTS: Record<StatusTone, string> = {
  neutral: 'border-l-[#1a1d21]',
  ok: 'border-l-[#478603]',
  warn: 'border-l-[#b07300]',
  bad: 'border-l-[#b3392f]',
  info: 'border-l-[#8a939d]',
};

type Props = {
  items: AttentionItem[];
  label?: string;
  className?: string;
};

/**
 * Fila de atenção: cada bloco traz o número, a frase do porquê e uma única ação
 * que leva à visão já filtrada. Blocos com zero não entram na lista.
 *
 * @example <AttentionList items={[{ key: 'falha', count: 3, tone: 'bad', title: 'Login com falha no D-10', reason: '…', action: { label: 'Ver falhas', to: '?secao=d10&…' } }]} />
 */
export function AttentionList({ items, label = 'Fila de atenção', className }: Props) {
  if (items.length === 0) return null;
  return (
    <ul aria-label={label} className={cn('grid gap-3', className)}>
      {items.map((item) => {
        const tone = item.tone ?? 'neutral';
        return (
          <li
            key={item.key}
            className={cn(
              'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-border border-l-[3px] bg-card px-4 py-3 shadow-[0_1px_2px_rgba(21,24,28,0.04)]',
              ACCENTS[tone],
            )}
          >
            {typeof item.count === 'number' && (
              <p className="w-16 shrink-0 text-[28px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-foreground">
                {item.count}
              </p>
            )}
            <div className="grid min-w-0 flex-1 basis-[220px] gap-0.5">
              <p className="text-sm font-semibold text-foreground">{item.title}</p>
              <p className="text-sm leading-snug text-muted-foreground [overflow-wrap:anywhere]">{item.reason}</p>
            </div>
            {item.action.to ? (
              <Button asChild variant="outline" size="sm" className="h-8 px-3 text-xs">
                <Link to={item.action.to}>{item.action.label}</Link>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-3 text-xs"
                onClick={item.action.onClick}
              >
                {item.action.label}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
