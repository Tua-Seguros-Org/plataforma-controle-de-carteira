import { useRef, type ReactNode } from 'react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Título acessível do drawer (vira o título do diálogo). */
  title: ReactNode;
  /** Descrição curta abaixo do título. */
  description: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

/**
 * Drawer único de detalhe (Inspector): abre à direita com dados, linha do tempo
 * e ações do item. Usa Sheet (Radix Dialog): Esc fecha, o foco fica preso no
 * drawer e volta ao elemento que o abriu, e o título é anunciado pelo leitor.
 *
 * @example <Inspector open={aberto} onOpenChange={setAberto} title="Cliente X" description="Operadora · Produto">…</Inspector>
 */
export function Inspector({ open, onOpenChange, title, description, children, footer, className }: Props) {
  /* Sem SheetTrigger, o Radix não guarda o acionador: lembramos quem abriu e devolvemos o foco ao fechar. */
  const acionador = useRef<HTMLElement | null>(null);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={cn('w-full overflow-y-auto border-l-border sm:max-w-lg', className)}
        onOpenAutoFocus={() => {
          acionador.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          if (acionador.current && document.contains(acionador.current)) {
            event.preventDefault();
            acionador.current.focus();
          }
          acionador.current = null;
        }}
      >
        <SheetHeader>
          <SheetTitle className="pr-6 [overflow-wrap:anywhere]">{title}</SheetTitle>
          <SheetDescription className="[overflow-wrap:anywhere]">{description}</SheetDescription>
        </SheetHeader>
        <div className="mt-4 grid gap-4">{children}</div>
        {footer && <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">{footer}</div>}
      </SheetContent>
    </Sheet>
  );
}
