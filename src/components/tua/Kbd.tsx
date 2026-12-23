import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Props = {
  children: ReactNode;
  className?: string;
};

/**
 * Tecla ou atalho em texto (ex.: ⌘K, Ctrl K, Esc). Use ao lado de um controle ou rodapé
 * para mostrar o atalho de teclado correspondente.
 *
 * @example <Kbd>Ctrl K</Kbd>
 */
export function Kbd({ children, className }: Props) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 shrink-0 items-center rounded border border-border bg-muted px-1.5 font-sans text-[11px] font-medium leading-none text-muted-foreground',
        className,
      )}
    >
      {children}
    </kbd>
  );
}
