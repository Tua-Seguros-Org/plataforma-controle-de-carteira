import type { ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Props = {
  title?: string;
  description?: ReactNode;
  /** Erro capturado; a mensagem é exibida em pt-BR quando existir. */
  error?: unknown;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
};

function mensagem(error: unknown) {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  return '';
}

/**
 * Estado de erro de uma seção ou página, com ação de tentar de novo.
 *
 * @example <ErrorState error={erro} onRetry={() => void carregar()} />
 */
export function ErrorState({
  title = 'Não foi possível carregar',
  description,
  error,
  onRetry,
  retryLabel = 'Tentar novamente',
  className,
}: Props) {
  const detalhe = mensagem(error);
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-start gap-2 rounded-lg border border-[#f1c9c4] bg-[#fdf3f2] px-4 py-4 text-left',
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#b3392f]" aria-hidden="true" />
        <div className="grid gap-1">
          <p className="text-sm font-semibold text-[#7c241f]">{title}</p>
          {description && <p className="text-sm text-[#7c241f]/85">{description}</p>}
          {detalhe && <p className="text-sm text-[#7c241f]/85">{detalhe}</p>}
        </div>
      </div>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" className="ml-6" onClick={onRetry}>
          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
