import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

type Props = {
  label?: string;
  className?: string;
};

/** Carregamento padrão de página: cabeçalho, cartões e bloco de conteúdo. */
export function PageSkeleton({ label = 'Carregando…', className }: Props) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={cn('grid min-w-0 grid-cols-1 gap-5', className)}>
      <span className="sr-only">{label}</span>
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-72 max-w-full" />
        <Skeleton className="h-4 w-[52ch] max-w-full" />
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[104px] rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  );
}
