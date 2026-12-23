import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StatusTone = 'ok' | 'warn' | 'bad' | 'neutral' | 'info';

/** Paleta Tua: verde, âmbar, vermelho, carvão e cinza — sem azul. */
const TONES: Record<StatusTone, string> = {
  ok: 'border-[#cfe3c0] bg-[#eaf5e2] text-[#2f5b19]',
  warn: 'border-[#efdcb2] bg-[#fff2da] text-[#795000]',
  bad: 'border-[#f1c9c4] bg-[#fdecea] text-[#8f2a24]',
  neutral: 'border-[#d5d9de] bg-[#e9ebee] text-[#1a1d21]',
  info: 'border-[#dce0e4] bg-[#eef0f2] text-[#4b5560]',
};

const DOTS: Record<StatusTone, string> = {
  ok: 'bg-[#478603]',
  warn: 'bg-[#a86a00]',
  bad: 'bg-[#b3392f]',
  neutral: 'bg-[#1a1d21]',
  info: 'bg-[#7c8794]',
};

type Props = {
  tone?: StatusTone;
  children: ReactNode;
  /** Mostra um ponto colorido antes do texto. */
  dot?: boolean;
  icon?: ReactNode;
  title?: string;
  className?: string;
};

/**
 * Selo semântico de estado. Use para login confirmado, credencial desatualizada,
 * pendente, não testado etc., sempre com o mesmo tom para o mesmo significado.
 *
 * @example <StatusBadge tone="ok" dot>Login confirmado</StatusBadge>
 */
export function StatusBadge({ tone = 'neutral', children, dot = false, icon, title, className }: Props) {
  return (
    <span
      title={title}
      data-tone={tone}
      className={cn(
        'tua-transicao inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-[18px]',
        TONES[tone],
        className,
      )}
    >
      {dot && <span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOTS[tone])} />}
      {icon}
      {children}
    </span>
  );
}
