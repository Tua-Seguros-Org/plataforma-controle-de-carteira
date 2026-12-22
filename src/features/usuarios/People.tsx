import { useId, useState } from 'react';
import { ArrowLeft, MoreVertical } from 'lucide-react';
import { toast } from 'sonner';
import {
  actionNames,
  delegableCatalog,
  emptyMandate,
  grantName,
  scopeName,
  states,
  summarize,
  type Catalog,
  type Detail,
  type Grant,
  type Mandate,
  type Page,
  type Person,
} from './model';
import { AccessSummary, Checklist, EstadoBadge, ErrorNotice, GrantsEditor, Pager, QueryView } from './shared';
import { useCommand, useQuery } from './operations';
import {
  ConfirmDialog,
  DataTable,
  Field,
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
import { Textarea } from '@/components/ui/textarea';

const SECAO = 'grid min-w-0 gap-3';
const CARTAO = 'grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4';
const PAINEL = 'grid min-w-0 gap-3 rounded-lg border border-border border-l-[3px] border-l-foreground bg-card p-4';

const OPERACOES: Record<string, { titulo: string; texto: string }> = {
  active: { titulo: 'Revisar reativação', texto: 'Ao reativar, a pessoa poderá usar estas permissões:' },
  suspended: { titulo: 'Suspender vínculo', texto: 'A próxima operação protegida será bloqueada.' },
  revoked: {
    titulo: 'Revogar vínculo',
    texto: 'A revogação encerra as concessões. Um retorno exigirá novo convite.',
  },
  transfer: {
    titulo: 'Transferir titularidade',
    texto: 'O destinatário deverá aceitar a titularidade. A proposta e o aceite exigem login recente.',
  },
};

export function EffectiveAccess({ person, catalog }: { person: Detail; catalog: Catalog }) {
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-semibold text-foreground">Acesso efetivo por carteira</h3>
      {person.effective.length ? (
        <ul className="grid list-disc gap-1 pl-5 text-sm text-foreground">
          {person.effective.map((item, i) => {
            const profile = catalog.profiles.find(
              (p) => p.id === item.source || 'profile:' + p.id === item.source,
            );
            return (
              <li key={i} className="break-words">
                <strong className="font-semibold">{scopeName(catalog, item.scopeId)}</strong> ·{' '}
                {actionNames[item.action]}{' '}
                <span className="text-xs text-muted-foreground">
                  Origem:{' '}
                  {profile?.name ?? (item.source === 'direct' ? 'Concessão direta' : 'Perfil atribuído')}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhuma ação de carteira disponível.</p>
      )}
    </section>
  );
}

function GrantForm({
  person,
  catalog,
  onSaved,
}: {
  person: Detail;
  catalog: Catalog;
  onSaved: () => void;
}) {
  const [grants, setGrants] = useState<Grant[]>(person.grants);
  const [version] = useState(person.version);
  const [review, setReview] = useState(false);
  const { run, error, pending } = useCommand();
  const previous = summarize(person.grants, catalog);
  const next = summarize(grants, catalog);
  const changed = JSON.stringify(grants) !== JSON.stringify(person.grants);
  return (
    <section className={PAINEL}>
      <h2 className="text-base font-semibold text-foreground">Editar acesso</h2>
      {review ? (
        <>
          <h3 className="text-sm font-semibold text-foreground">Alterações no acesso efetivo</h3>
          <p className="text-sm text-foreground">
            Ganha: {next.filter((a) => !previous.includes(a)).join(', ') || 'nenhuma ação'}.
          </p>
          <p className="text-sm text-foreground">
            Perde: {previous.filter((a) => !next.includes(a)).join(', ') || 'nenhuma ação'}.
          </p>
          <h3 className="text-sm font-semibold text-foreground">Concessões após salvar</h3>
          <ul className="list-disc pl-5 text-sm text-foreground">
            {grants.map((g, i) => (
              <li key={i}>
                {scopeName(catalog, g.scopeId)} · {grantName(catalog, g)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <GrantsEditor catalog={catalog} value={grants} onChange={setGrants} />
      )}
      <ErrorNotice error={error} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={!changed || pending}
          onClick={
            review
              ? () => void run('user.grants', { userId: person.id, version, grants }, onSaved)
              : () => setReview(true)
          }
        >
          {review ? 'Salvar permissões' : 'Revisar permissões'}
        </Button>
        {review && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => setReview(false)}>
            Voltar
          </Button>
        )}
      </div>
    </section>
  );
}

function MandateForm({
  person,
  catalog,
  onSaved,
}: {
  person: Detail;
  catalog: Catalog;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Mandate>({ ...emptyMandate, ...person.mandate });
  const [version] = useState(person.version);
  const [emails, setEmails] = useState(draft.emails.join('\n'));
  const [search, setSearch] = useState('');
  const [cursor, setCursor] = useState('');
  const [review, setReview] = useState(false);
  const auditorId = useId();
  const members = useQuery<Page<Person>>('users.list', { search, ...(cursor && { cursor }), limit: 20 });
  const { run, error, pending } = useCommand();
  const addresses = [
    ...new Set(
      emails
        .split(/[\s,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  const valid = addresses.every((email) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email));
  return (
    <section className={PAINEL}>
      <h2 className="text-base font-semibold text-foreground">Delegação e auditoria</h2>
      <p className="text-sm text-foreground">
        O mandato limita as pessoas, destinatários, carteiras e ações que este gestor pode administrar.
      </p>
      <Field label="Buscar membros para o mandato">
        <Input
          type="search"
          value={search}
          className="h-9"
          onChange={(e) => {
            setSearch(e.target.value);
            setCursor('');
            setReview(false);
          }}
        />
      </Field>
      <QueryView query={members}>
        {(page) => (
          <div className={SECAO}>
            <Checklist
              legend="Membros gerenciáveis"
              options={page.items
                .filter((p) => p.id !== person.id && p.role !== 'owner')
                .map((p) => ({ id: p.id, name: p.email }))}
              value={draft.members}
              onChange={(ids) => {
                setDraft({ ...draft, members: ids });
                setReview(false);
              }}
            />
            <Pager cursor={cursor} next={page.nextCursor} change={setCursor} />
          </div>
        )}
      </QueryView>
      <Field label="E-mails que o gestor pode convidar">
        <Textarea
          rows={3}
          value={emails}
          onChange={(e) => {
            setEmails(e.target.value);
            setReview(false);
          }}
          placeholder="Um endereço por linha"
        />
      </Field>
      {!valid && (
        <p role="alert" className="text-xs font-medium text-destructive">
          Confira os endereços de e-mail.
        </p>
      )}
      <Checklist
        legend="Carteiras delegáveis"
        options={catalog.scopes}
        value={draft.scopes}
        onChange={(scopes) => {
          setDraft({ ...draft, scopes });
          setReview(false);
        }}
      />
      <Checklist
        legend="Ações delegáveis"
        options={catalog.actions.map((a) => ({ id: a, name: actionNames[a] }))}
        value={draft.actions}
        onChange={(actions) => {
          setDraft({ ...draft, actions });
          setReview(false);
        }}
      />
      <div className="flex items-start gap-2">
        <Checkbox
          id={auditorId}
          checked={draft.auditor}
          onCheckedChange={(valor) => {
            setDraft({ ...draft, auditor: Boolean(valor) });
            setReview(false);
          }}
        />
        <label htmlFor={auditorId} className="min-w-0 text-sm font-normal leading-snug text-foreground">
          Mandato de auditor, somente leitura de diretório e histórico dos membros selecionados
        </label>
      </div>
      {review && (
        <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground">
          Aplicar a {person.email} um mandato com {draft.members.length} membro(s), {addresses.length}{' '}
          destinatário(s), {draft.scopes.length} carteira(s) e {draft.actions.length} ação(ões)? Auditoria{' '}
          {draft.auditor ? 'habilitada' : 'desabilitada'}.
        </p>
      )}
      <ErrorNotice error={error} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={!valid || pending}
          onClick={
            review
              ? () =>
                  void run(
                    'user.mandate',
                    { userId: person.id, version, mandate: { ...draft, emails: addresses } },
                    onSaved,
                  )
              : () => setReview(true)
          }
        >
          {review ? 'Salvar mandato' : 'Revisar mandato'}
        </Button>
      </div>
    </section>
  );
}

function PersonDetail({
  id,
  me,
  catalog,
  refreshMe,
  onClose,
}: {
  id: string;
  me: Detail;
  catalog: Catalog;
  refreshMe: () => void;
  onClose: () => void;
}) {
  const query = useQuery<Detail>('user.get', { userId: id });
  const [panel, setPanel] = useState('');
  const [target, setTarget] = useState<{ operation: string; version: number }>();
  const { run, error, pending } = useCommand();
  const updated = () => {
    setPanel('');
    setTarget(undefined);
    toast.success('Alteração registrada.');
    query.refresh();
    refreshMe();
  };
  return (
    <div className="grid min-w-0 gap-4">
      <div>
        <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={onClose}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar aos usuários
        </Button>
      </div>
      <QueryView query={query}>
        {(person) => {
          const operacao = target?.operation ?? '';
          const alvo = OPERACOES[operacao];
          const permissoes = summarize(person.grants, catalog).join(' · ');
          return (
            <div className="grid min-w-0 gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="grid min-w-0 gap-0.5">
                  <h2 className="break-words text-xl font-semibold tracking-tight text-foreground">
                    {person.name || 'Ficha da pessoa'}
                  </h2>
                  <p className="break-words text-sm text-muted-foreground">{person.email}</p>
                </div>
                <EstadoBadge estado={person.status} />
              </div>
              <section className={CARTAO}>
                <h2 className="text-base font-semibold text-foreground">Vínculo e permissões</h2>
                <p className="text-sm text-muted-foreground">
                  {person.role === 'owner' ? 'Titular da TUA' : 'Membro da TUA'}
                </p>
                <h3 className="text-sm font-semibold text-foreground">Concessões atribuídas</h3>
                {person.grants.length ? (
                  <ul className="list-disc pl-5 text-sm text-foreground">
                    {person.grants.map((g, i) => (
                      <li key={i}>
                        {scopeName(catalog, g.scopeId)} · {grantName(catalog, g)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Sem concessões atribuídas.</p>
                )}
                <EffectiveAccess person={person} catalog={catalog} />
                <div className="flex flex-wrap gap-2">
                  {person.canManage && ['active', 'suspended'].includes(person.status) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setTarget(undefined);
                        setPanel(panel === 'grants' ? '' : 'grants');
                      }}
                    >
                      Editar permissões
                    </Button>
                  )}
                  {me.capabilities.owner && person.role !== 'owner' && person.status === 'active' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setTarget(undefined);
                        setPanel(panel === 'mandate' ? '' : 'mandate');
                      }}
                    >
                      Editar mandato
                    </Button>
                  )}
                  {person.canManage &&
                    person.role !== 'owner' &&
                    person.id !== me.id &&
                    person.status !== 'revoked' && (
                      <>
                        {['active', 'suspended'].includes(person.status) && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setPanel('');
                              setTarget({
                                operation: person.status === 'active' ? 'suspended' : 'active',
                                version: person.version,
                              });
                            }}
                          >
                            {person.status === 'active' ? 'Suspender acesso' : 'Reativar acesso'}
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => {
                            setPanel('');
                            setTarget({ operation: 'revoked', version: person.version });
                          }}
                        >
                          Revogar acesso
                        </Button>
                      </>
                    )}
                  {me.capabilities.owner && person.role !== 'owner' && person.status === 'active' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPanel('');
                        setTarget({ operation: 'transfer', version: person.version });
                      }}
                    >
                      Propor transferência de titularidade
                    </Button>
                  )}
                </div>
              </section>
              {panel === 'grants' && (
                <GrantForm person={person} catalog={delegableCatalog(catalog, me)} onSaved={updated} />
              )}
              {panel === 'mandate' && <MandateForm person={person} catalog={catalog} onSaved={updated} />}
              <ConfirmDialog
                open={Boolean(target)}
                onOpenChange={(open) => {
                  if (!open && !pending) setTarget(undefined);
                }}
                title={alvo?.titulo ?? 'Confirmar operação'}
                description={
                  <span className="grid gap-1.5">
                    <span>{alvo?.texto}</span>
                    <span className="font-medium text-foreground">{person.email}</span>
                    {operacao === 'active' && (
                      <span>Permissões mantidas: {permissoes || 'nenhuma'}.</span>
                    )}
                    {error && (
                      <span role="alert" className="font-medium text-destructive">
                        {error}
                      </span>
                    )}
                  </span>
                }
                confirmLabel="Confirmar"
                cancelLabel="Cancelar"
                tone={operacao === 'revoked' ? 'destructive' : 'default'}
                loading={pending}
                onConfirm={() => {
                  if (!target) return;
                  void run(
                    target.operation === 'transfer' ? 'transfer.propose' : 'user.status',
                    target.operation === 'transfer'
                      ? { userId: id }
                      : { userId: id, version: target.version, status: target.operation, reviewed: true },
                    updated,
                  );
                }}
              />
            </div>
          );
        }}
      </QueryView>
    </div>
  );
}

export function People({
  me,
  catalog,
  refreshMe,
  onInvite,
}: {
  me: Detail;
  catalog: Catalog;
  refreshMe: () => void;
  onInvite: () => void;
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [profileId, setProfile] = useState('');
  const [cursor, setCursor] = useState('');
  const [selected, setSelected] = useState('');
  const compacta = useCompactViewport();
  const query = useQuery<Page<Person>>(
    'users.list',
    {
      ...(search && { search }),
      ...(status && { status }),
      ...(profileId && { profileId }),
      ...(cursor && { cursor }),
      limit: 20,
    },
    !selected,
  );
  if (selected)
    return (
      <PersonDetail
        key={selected}
        id={selected}
        me={me}
        catalog={catalog}
        refreshMe={refreshMe}
        onClose={() => {
          setSelected('');
          query.refresh();
        }}
      />
    );

  const colunas: DataTableColumn<Person>[] = [
    {
      id: 'pessoa',
      header: 'Pessoa',
      kind: 'text',
      value: (p) => `${p.name} ${p.email}`,
      cell: (p) => (
        <div className="grid gap-0.5">
          <span className="break-words text-sm font-medium text-foreground">{p.name || p.email}</span>
          {p.name && p.name !== p.email && (
            <span className="break-words text-xs text-muted-foreground">{p.email}</span>
          )}
        </div>
      ),
    },
    {
      id: 'situacao',
      header: 'Situação',
      kind: 'badge',
      value: (p) => states[p.status] ?? p.status,
      cell: (p) => <EstadoBadge estado={p.status} />,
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
          aria-label={`Abrir ficha de ${p.email}`}
          onClick={() => setSelected(p.id)}
        >
          Abrir ficha
        </Button>
      ),
    },
  ];

  const colunasCelular: DataTableColumn<Person>[] = [
    {
      id: 'pessoa',
      header: 'Pessoa',
      kind: 'text',
      value: (p) => `${p.name} ${p.email}`,
      cell: (p) => (
        <div className="grid gap-1">
          <span className="break-words text-sm font-medium text-foreground">{p.name || p.email}</span>
          {p.name && p.name !== p.email && (
            <span className="break-words text-xs text-muted-foreground">{p.email}</span>
          )}
          <EstadoBadge estado={p.status} />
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
              aria-label={`Ações de ${p.email}`}
            >
              <MoreVertical className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setSelected(p.id)}>Abrir ficha</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">Usuários</h2>
        {me.capabilities.invite && (
          <Button type="button" onClick={onInvite}>
            Adicionar usuário
          </Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Buscar usuários">
          <Input
            type="search"
            placeholder="Nome ou e-mail"
            value={search}
            className="h-9"
            onChange={(e) => {
              setSearch(e.target.value);
              setCursor('');
            }}
          />
        </Field>
        <Select
          value={status || 'todas'}
          onValueChange={(valor) => {
            setStatus(valor === 'todas' ? '' : valor);
            setCursor('');
          }}
        >
          <Field label="Situação">
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="todas">Todas</SelectItem>
            {['active', 'pending', 'suspended', 'revoked'].map((s) => (
              <SelectItem key={s} value={s}>
                {states[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={profileId || 'todos'}
          onValueChange={(valor) => {
            setProfile(valor === 'todos' ? '' : valor);
            setCursor('');
          }}
        >
          <Field label="Perfil">
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="todos">Todos</SelectItem>
            {catalog.profiles.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <QueryView query={query}>
        {(page) => (
          <div className={SECAO}>
            <p className="text-xs text-muted-foreground">{page.total} vínculo(s) encontrado(s)</p>
            <DataTable
              data={page.items}
              columns={compacta ? colunasCelular : colunas}
              rowId={(p) => p.id}
              caption="Usuários"
              emptyTitle="Nenhum usuário encontrado."
              emptyDescription="Ajuste a busca ou os filtros de situação e perfil."
              densityToggle={false}
              pageSize={false}
            />
            <Pager cursor={cursor} next={page.nextCursor} change={setCursor} />
          </div>
        )}
      </QueryView>
    </div>
  );
}
