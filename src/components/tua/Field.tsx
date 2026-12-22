import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

type ControlProps = {
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'aria-required'?: boolean;
};

export type FieldProps = {
  label: ReactNode;
  /** id do controle; sem ele, usa o id do filho ou gera um. */
  htmlFor?: string;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  className?: string;
  /** O controle em si: um único Input, Textarea ou SelectTrigger do sistema. */
  children: ReactElement<ControlProps>;
};

/**
 * Campo de formulário com rótulo, dica e erro, ligando aria-invalid e
 * aria-describedby ao controle filho.
 *
 * @example <Field label="E-mail" hint="pessoa@tuaseguros.com.br" error={erro}><Input value={email} /></Field>
 */
export function Field({ label, htmlFor, hint, error, required, className, children }: FieldProps) {
  const autoId = useId();
  const controlId = htmlFor ?? children.props.id ?? autoId;
  const errorId = error ? `${controlId}-erro` : undefined;
  const hintId = hint && !error ? `${controlId}-dica` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  const control = cloneElement(children, {
    id: controlId,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    'aria-required': required || undefined,
  });

  return (
    <div className={cn('grid min-w-0 gap-1.5', className)}>
      <label htmlFor={controlId} className="text-xs font-semibold text-foreground">
        {label}
        {required && (
          <span className="ml-0.5 text-destructive" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {control}
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
