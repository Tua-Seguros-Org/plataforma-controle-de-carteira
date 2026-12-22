import type { ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  /** destructive pinta o botão de confirmação em vermelho. */
  tone?: 'default' | 'destructive';
  loading?: boolean;
};

/**
 * Confirmação de ação sensível antes de executar.
 *
 * @example <ConfirmDialog open={aberto} onOpenChange={setAberto} title="Excluir pessoa?" description="Ela perde o acesso na hora." confirmLabel="Excluir" tone="destructive" onConfirm={excluir} />
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  onConfirm,
  tone = 'default',
  loading = false,
}: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="border-border bg-card">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-foreground">{title}</AlertDialogTitle>
          {description && (
            <AlertDialogDescription className="text-sm text-muted-foreground">{description}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <button type="button" className={cn(buttonVariants({ variant: 'outline' }), 'mt-0')} disabled={loading}>
              {cancelLabel}
            </button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <button
              type="button"
              className={cn(buttonVariants({ variant: tone === 'destructive' ? 'destructive' : 'default' }))}
              disabled={loading}
              onClick={(event) => {
                event.preventDefault();
                void onConfirm();
              }}
            >
              {loading ? 'Aguarde…' : confirmLabel}
            </button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
