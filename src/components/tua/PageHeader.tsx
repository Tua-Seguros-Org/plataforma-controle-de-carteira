import type { ReactNode } from 'react';

type Props = {
  kicker?: string;
  title: string;
  titleId?: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Trilha opcional acima do título, ex.: Tua Seguros / D-10. */
  breadcrumb?: ReactNode;
};

/** Cabeçalho padrão das páginas: trilha opcional, etiqueta, título, descrição e ações à direita. */
export function PageHeader({ kicker, title, titleId, description, actions, breadcrumb }: Props) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
      <div className="grid min-w-0 gap-1">
        {breadcrumb && (
          <nav aria-label={`Trilha de navegação: ${title}`} className="text-xs text-muted-foreground">
            {breadcrumb}
          </nav>
        )}
        {kicker && (
          <p className="text-[11px] font-bold uppercase tracking-[0.09em] text-[#4c7a2f]">{kicker}</p>
        )}
        <h1 id={titleId} className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">
          {title}
        </h1>
        {description && (
          <p className="max-w-[78ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
