import { useId, useState, type ReactNode } from 'react';
import { ErrorState, Field, PageSkeleton, StatusBadge, type StatusTone } from '@/components/tua';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { useQuery } from './operations';
import { actionNames, grantName, scopeName, states, summarize, type Catalog, type Grant } from './model';

export function QueryView<T>({
  query,
  children,
}: {
  query: ReturnType<typeof useQuery<T>>;
  children: (data: T) => ReactNode;
}) {
  if (query.error) return <ErrorState error={query.error} onRetry={query.refresh} />;
  if (!query.data) return <PageSkeleton />;
  return <>{children(query.data)}</>;
}

/** Tom do selo por estado de vínculo, convite ou entrega: mesmo significado, mesma cor. */
const TONS_ESTADO: Record<string, StatusTone> = {
  active: 'ok',
  accepted: 'ok',
  sent: 'ok',
  pending: 'warn',
  queued: 'info',
  sending: 'info',
  suspended: 'warn',
  uncertain: 'warn',
  failed: 'bad',
  revoked: 'bad',
  expired: 'neutral',
  cancelled: 'neutral',
};

export function EstadoBadge({ estado }: { estado: string }) {
  return <StatusBadge tone={TONS_ESTADO[estado] ?? 'neutral'}>{states[estado] ?? estado}</StatusBadge>;
}

export function ErrorNotice({ error }: { error: string }) {
  return error ? (
    <ErrorState
      title="Não foi possível concluir a operação"
      error={error}
      onRetry={() => window.location.reload()}
      retryLabel="Descartar edição e recarregar"
    />
  ) : null;
}

export function Pager({
  cursor,
  next,
  change,
}: {
  cursor?: string;
  next?: string;
  change: (value: string) => void;
}) {
  if (!cursor && !next) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {cursor && (
        <Button type="button" variant="outline" size="sm" onClick={() => change('')}>
          Primeira página
        </Button>
      )}
      {next && (
        <Button type="button" variant="outline" size="sm" onClick={() => change(next)}>
          Próxima página
        </Button>
      )}
    </div>
  );
}

export function Checklist<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: { id: T; name: string }[];
  value: T[];
  onChange: (items: T[]) => void;
}) {
  const baseId = useId();
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="text-xs font-semibold text-foreground">{legend}</legend>
      {options.length ? (
        <div className="grid gap-1.5 rounded-lg border border-border bg-card p-3 sm:grid-cols-2">
          {options.map((option, index) => {
            const id = `${baseId}-${index}`;
            return (
              <div key={option.id} className="flex min-w-0 items-center gap-2">
                <Checkbox
                  id={id}
                  checked={value.includes(option.id)}
                  onCheckedChange={(checked) =>
                    onChange(checked ? [...value, option.id] : value.filter((item) => item !== option.id))
                  }
                />
                <label htmlFor={id} className="min-w-0 break-words text-sm font-normal text-foreground">
                  {option.name}
                </label>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Nenhuma opção disponível.</p>
      )}
    </fieldset>
  );
}

export function GrantsEditor({
  value,
  onChange,
  catalog,
}: {
  value: Grant[];
  onChange: (next: Grant[]) => void;
  catalog: Catalog;
}) {
  const [scope, setScope] = useState('');
  const [choice, setChoice] = useState('');
  const profile = catalog.profiles.find((p) => p.id === choice);
  const action = catalog.actions.find((item) => item === choice);
  const duplicate = value.some(
    (item) => item.scopeId === scope && (item.action === choice || item.profileId === choice),
  );
  return (
    <section className="grid min-w-0 gap-3">
      <h3 className="text-sm font-semibold text-foreground">Permissões por carteira</h3>
      {value.length > 0 && (
        <ul className="grid gap-2">
          {value.map((grant, i) => (
            <li
              key={[grant.scopeId, grant.action || grant.profileId].join(':')}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm"
            >
              <span className="min-w-0 break-words">
                {scopeName(catalog, grant.scopeId)} · {grantName(catalog, grant)}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={
                  'Retirar ' + grantName(catalog, grant) + ' de ' + scopeName(catalog, grant.scopeId)
                }
                onClick={() => onChange(value.filter((_, idx) => idx !== i))}
              >
                Retirar
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
        <Select value={scope} onValueChange={setScope}>
          <Field label="Carteira">
            <SelectTrigger className="h-9">
              <SelectValue placeholder="Selecione" />
            </SelectTrigger>
          </Field>
          <SelectContent>
            {catalog.scopes.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={choice} onValueChange={setChoice}>
          <Field label="Perfil ou ação">
            <SelectTrigger className="h-9">
              <SelectValue placeholder="Selecione" />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Perfis</SelectLabel>
              {catalog.profiles
                .filter((p) => !p.archived)
                .map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
            </SelectGroup>
            <SelectGroup>
              <SelectLabel>Ações diretas</SelectLabel>
              {catalog.actions.map((a) => (
                <SelectItem key={a} value={a}>
                  {actionNames[a]}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          className="h-9"
          disabled={!scope || (!profile && !action) || duplicate}
          onClick={() =>
            onChange([
              ...value,
              profile ? { scopeId: scope, profileId: profile.id } : { scopeId: scope, action },
            ])
          }
        >
          Incluir permissão
        </Button>
      </div>
    </section>
  );
}

export function AccessSummary({ grants, catalog }: { grants: Grant[]; catalog: Catalog }) {
  const entries = summarize(grants, catalog);
  return entries.length ? (
    <ul className="list-disc pl-5 text-sm text-foreground">
      {entries.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-muted-foreground">Sem permissões de carteira.</p>
  );
}
