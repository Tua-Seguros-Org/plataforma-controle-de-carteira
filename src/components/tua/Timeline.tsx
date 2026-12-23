import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { StatusTone } from './StatusBadge';

export type TimelineEntry = {
  key?: string | number;
  /** Instante ISO do evento. */
  em: string;
  label: string;
  detail?: ReactNode;
  meta?: ReactNode;
  tone?: StatusTone;
};

const DOT: Record<StatusTone, string> = {
  ok: 'border-[#478603] bg-[#eaf5e2]',
  warn: 'border-[#a86a00] bg-[#fff2da]',
  bad: 'border-[#b3392f] bg-[#fdecea]',
  neutral: 'border-[#1a1d21] bg-[#e9ebee]',
  info: 'border-[#7c8794] bg-[#eef0f2]',
};

function quando(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
}

type Props = {
  entries: TimelineEntry[];
  label?: string;
  empty?: ReactNode;
  className?: string;
};

/**
 * Linha do tempo vertical do kit: etapas com hora, rótulo e detalhe.
 * Use em drawers, históricos e auditoria de um item.
 *
 * @example <Timeline label="Linha do tempo do login" entries={[{ em, label: 'Pedido enviado ao Galt', tone: 'warn' }]} />
 */
export function Timeline({ entries, label, empty = 'Sem eventos registrados.', className }: Props) {
  if (entries.length === 0) {
    return <p className={cn('text-sm text-muted-foreground', className)}>{empty}</p>;
  }
  return (
    <ol aria-label={label} className={cn('grid gap-0', className)}>
      {entries.map((e, i) => (
        <li key={e.key ?? i} className="grid grid-cols-[1.5rem_1fr] gap-x-2 pb-3 last:pb-0">
          <div className="relative flex justify-center" aria-hidden="true">
            <span className={cn('mt-1 h-2.5 w-2.5 rounded-full border-2', DOT[e.tone ?? 'neutral'])} />
            {i < entries.length - 1 && <span className="absolute bottom-0 left-1/2 top-4 w-px -translate-x-1/2 bg-border" />}
          </div>
          <div className="grid min-w-0 gap-0.5">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">{e.label}</p>
              <time dateTime={e.em} className="text-xs tabular-nums text-muted-foreground">
                {quando(e.em)}
              </time>
            </div>
            {e.detail && <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{e.detail}</p>}
            {e.meta && <p className="text-[11px] text-muted-foreground/90 [overflow-wrap:anywhere]">{e.meta}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
