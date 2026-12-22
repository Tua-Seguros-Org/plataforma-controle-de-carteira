import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { StatusTone } from './StatusBadge';

const ACCENTS: Record<StatusTone, string> = {
  neutral: 'border-l-[#1a1d21]',
  ok: 'border-l-[#478603]',
  warn: 'border-l-[#b07300]',
  bad: 'border-l-[#b3392f]',
  info: 'border-l-[#8a939d]',
};

const ICON_TONES: Record<StatusTone, string> = {
  neutral: 'bg-[#eef0f2] text-[#1a1d21]',
  ok: 'bg-[#eaf5e2] text-[#2f5b19]',
  warn: 'bg-[#fff2da] text-[#795000]',
  bad: 'bg-[#fdecea] text-[#8f2a24]',
  info: 'bg-[#eef0f2] text-[#4b5560]',
};

type Props = {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: StatusTone;
  icon?: ReactNode;
  loading?: boolean;
  className?: string;
};

/**
 * Cartão de número do kit executivo: rótulo, valor grande tabular e apoio.
 *
 * @example <KpiCard label="Total de acessos" value={12} hint="8 portais" tone="ok" />
 */
export function KpiCard({ label, value, hint, tone = 'neutral', icon, loading = false, className }: Props) {
  return (
    <article
      data-tone={tone}
      className={cn(
        'min-w-0 rounded-lg border border-border border-l-[3px] bg-card px-4 py-3.5 shadow-[0_1px_2px_rgba(21,24,28,0.04)]',
        ACCENTS[tone],
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">{label}</p>
        {icon && (
          <span
            aria-hidden="true"
            className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md', ICON_TONES[tone])}
          >
            {icon}
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-24" />
      ) : (
        <p className="mt-1 text-[30px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
          {value}
        </p>
      )}
      {hint && <p className="mt-2 text-xs leading-snug text-muted-foreground">{hint}</p>}
    </article>
  );
}
