import { useId, useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { toast } from 'sonner';
import { adminCall } from './api';
import { actionNames, scopeName, type Action, type Catalog, type Profile } from './model';
import { Checklist, ErrorNotice } from './shared';
import { useCommand } from './operations';
import {
  DataTable,
  Field,
  StatusBadge,
  useCompactViewport,
  type DataTableColumn,
} from '@/components/tua';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Impact = {
  affected: {
    id: string;
    email: string;
    changes: { scopeId: string; added: Action[]; removed: Action[] }[];
  }[];
  added: Action[];
  removed: Action[];
  previewToken: string;
};

const PAINEL =
  'grid min-w-0 gap-3 rounded-lg border border-border border-l-[3px] border-l-foreground bg-card p-4';

function ProfileForm({
  profile,
  catalog,
  onClose,
  onSaved,
}: {
  profile?: Profile;
  catalog: Catalog;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(profile?.name || '');
  const [actions, setActions] = useState<Action[]>(profile?.actions ?? []);
  const [archived, setArchived] = useState(Boolean(profile?.archived));
  const [replacementId, setReplacement] = useState('');
  const [impact, setImpact] = useState<Impact>();
  const [version] = useState(profile?.version);
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState('');
  const archiveId = useId();
  const { pending, error, run } = useCommand();
  const args = {
    name: name.trim(),
    actions,
    archived,
    ...(profile && { id: profile.id, version }),
    ...(archived && replacementId && { replacementId }),
  };
  async function submit() {
    if (impact) {
      await run('profile.save', { ...args, previewToken: impact.previewToken }, onSaved);
      return;
    }
    setChecking(true);
    setFailure('');
    try {
      setImpact(await adminCall<Impact>('profile.preview', args));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'Falha ao calcular o impacto.');
    } finally {
      setChecking(false);
    }
  }
  return (
    <form
      className={PAINEL}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2 className="text-base font-semibold text-foreground">
        {profile ? 'Editar perfil' : 'Novo perfil'}
      </h2>
      {impact ? (
        <>
          <p className="text-sm text-foreground">
            <strong className="font-semibold">{name.trim()}</strong>
            {archived ? ' · Arquivado para novas atribuições' : ''}
          </p>
          <p className="text-sm text-foreground">
            Ações adicionadas: {impact.added.map((a) => actionNames[a]).join(', ') || 'nenhuma'}.
          </p>
          <p className="text-sm text-foreground">
            Ações removidas: {impact.removed.map((a) => actionNames[a]).join(', ') || 'nenhuma'}.
          </p>
          <h3 className="text-sm font-semibold text-foreground">
            Usuários afetados ({impact.affected.length})
          </h3>
          {impact.affected.length > 0 && (
            <ul className="grid gap-2 rounded-md border border-border bg-background p-3 text-sm">
              {impact.affected.map((p) => (
                <li key={p.id} className="grid gap-0.5 break-words">
                  <span className="font-medium text-foreground">{p.email}</span>
                  {p.changes.map((c) => (
                    <span key={c.scopeId} className="text-xs text-muted-foreground">
                      {scopeName(catalog, c.scopeId)} · Ganha:{' '}
                      {c.added.map((a) => actionNames[a]).join(', ') || 'nenhuma ação'} · Perde:{' '}
                      {c.removed.map((a) => actionNames[a]).join(', ') || 'nenhuma ação'}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {replacementId && (
            <p className="text-sm text-foreground">
              As atribuições atuais passam para{' '}
              {catalog.profiles.find((p) => p.id === replacementId)?.name}.
            </p>
          )}
        </>
      ) : (
        <fieldset className="grid min-w-0 gap-3" disabled={checking}>
          <Field label="Nome do perfil" className="max-w-[420px]">
            <Input
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9"
            />
          </Field>
          <Checklist
            legend="Ações do perfil"
            value={actions}
            options={catalog.actions.map((id) => ({ id, name: actionNames[id] }))}
            onChange={setActions}
          />
          {profile && (
            <div className="flex items-start gap-2">
              <Checkbox
                id={archiveId}
                checked={archived}
                onCheckedChange={(valor) => setArchived(Boolean(valor))}
              />
              <label htmlFor={archiveId} className="text-sm font-normal text-foreground">
                Arquivar para novas atribuições
              </label>
            </div>
          )}
          {profile && archived && (
            <Select
              value={replacementId || 'manter'}
              onValueChange={(valor) => setReplacement(valor === 'manter' ? '' : valor)}
            >
              <Field label="Substituição nas atribuições atuais" className="max-w-[420px]">
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
              </Field>
              <SelectContent>
                <SelectItem value="manter">Manter perfil atribuído</SelectItem>
                {catalog.profiles
                  .filter((p) => p.id !== profile.id && !p.archived)
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}
        </fieldset>
      )}
      <ErrorNotice error={error || failure} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={checking || pending || !name.trim()}>
          {impact ? 'Salvar perfil' : 'Revisar impacto'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending || checking}
          onClick={impact ? () => setImpact(undefined) : onClose}
        >
          {impact ? 'Voltar à edição' : 'Cancelar'}
        </Button>
      </div>
    </form>
  );
}

export function Profiles({ catalog, refresh }: { catalog: Catalog; refresh: () => void }) {
  const [editing, setEditing] = useState('');
  const compacta = useCompactViewport();

  const colunas: DataTableColumn<Profile>[] = [
    {
      id: 'perfil',
      header: 'Perfil',
      kind: 'text',
      value: (p) => p.name,
      cell: (p) => <span className="break-words text-sm font-medium text-foreground">{p.name}</span>,
    },
    {
      id: 'permissoes',
      header: 'Ações do perfil',
      kind: 'text',
      value: (p) => p.actions.map((a) => actionNames[a]).join(' · '),
      cell: (p) => (
        <span className="break-words text-sm text-muted-foreground">
          {p.actions.map((a) => actionNames[a]).join(' · ') || 'Sem ações'}
        </span>
      ),
    },
    {
      id: 'situacao',
      header: 'Situação',
      kind: 'badge',
      value: (p) => (p.archived ? 'Arquivado' : 'Disponível'),
      cell: (p) => (
        <StatusBadge tone={p.archived ? 'neutral' : 'ok'}>
          {p.archived ? 'Arquivado' : 'Disponível'}
        </StatusBadge>
      ),
    },
    {
      id: 'acoes',
      header: '',
      kind: 'actions',
      cell: (p) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2 text-xs"
          aria-label={'Editar perfil ' + p.name}
          onClick={() => {
            setEditing(p.id);
          }}
        >
          Editar
        </Button>
      ),
    },
  ];

  const colunasCelular: DataTableColumn<Profile>[] = [
    {
      id: 'perfil',
      header: 'Perfil',
      kind: 'text',
      value: (p) => p.name,
      cell: (p) => (
        <div className="grid gap-1">
          <span className="break-words text-sm font-medium text-foreground">{p.name}</span>
          <StatusBadge tone={p.archived ? 'neutral' : 'ok'} className="justify-self-start">
            {p.archived ? 'Arquivado' : 'Disponível'}
          </StatusBadge>
          <span className="break-words text-xs text-muted-foreground">
            {p.actions.map((a) => actionNames[a]).join(' · ') || 'Sem ações'}
          </span>
        </div>
      ),
    },
    {
      id: 'acoes',
      header: '',
      kind: 'actions',
      width: 56,
      cell: (p) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label={'Ações do perfil ' + p.name}
            >
              <MoreVertical className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(p.id)}>Editar perfil</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">Perfis e permissões</h2>
        <Button
          type="button"
          onClick={() => {
            setEditing('new');
          }}
        >
          Criar perfil
        </Button>
      </div>
      {editing && (
        <ProfileForm
          key={editing}
          profile={catalog.profiles.find((p) => p.id === editing)}
          catalog={catalog}
          onClose={() => setEditing('')}
          onSaved={() => {
            setEditing('');
            toast.success('Perfil salvo.');
            refresh();
          }}
        />
      )}
      <DataTable
        data={catalog.profiles}
        columns={compacta ? colunasCelular : colunas}
        rowId={(p) => p.id}
        caption="Perfis de permissão"
        emptyTitle="Nenhum perfil cadastrado."
        emptyDescription="Crie um perfil para agrupar ações e atribuí-lo nas permissões por carteira."
        densityToggle={false}
        pageSize={false}
      />
    </div>
  );
}
