import { useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { toast } from 'sonner';
import { type Catalog, type Grant, displayDate, states } from './model';
import { AccessSummary, EstadoBadge, ErrorNotice, GrantsEditor, Pager, QueryView } from './shared';
import { useCommand, useQuery } from './operations';
import {
  ConfirmDialog,
  DataTable,
  Field,
  useCompactViewport,
  type DataTableColumn,
} from '@/components/tua';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Invitation = {
  id: string;
  email: string;
  status: string;
  generation: number;
  expires_at: string;
  created_at: string;
  last_attempt_at?: string;
  last_error?: string;
  proposal: { grants: Grant[] };
};
type InvitePage = { items: Invitation[]; next_cursor?: string };
const openStates = ['queued', 'sending', 'sent', 'failed', 'uncertain'];
const allStates = [...openStates, 'accepted', 'expired', 'cancelled'];
const PERGUNTAS: Record<string, string> = {
  cancel: 'Cancelar o convite de ',
  resend: 'Enviar um novo convite para ',
  sent: 'Confirmar a entrega para ',
  failed: 'Confirmar a falha de envio para ',
};
const PAINEL =
  'grid min-w-0 gap-3 rounded-lg border border-border border-l-[3px] border-l-foreground bg-card p-4';

const chave = (i: Invitation) => `${i.id}:${i.generation}`;

function InviteForm({
  catalog,
  recipients,
  onClose,
  onSaved,
}: {
  catalog: Catalog;
  recipients?: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [email, setEmail] = useState('');
  const [grants, setGrants] = useState<Grant[]>([]);
  const [review, setReview] = useState(false);
  const { pending, error, run } = useCommand();
  return (
    <form
      className={PAINEL}
      onSubmit={(e) => {
        e.preventDefault();
        if (!email.trim()) return;
        if (!review) {
          setReview(true);
          return;
        }
        void run('invite.create', { email: email.trim(), proposal: { grants } }, onSaved);
      }}
    >
      <h2 className="text-base font-semibold text-foreground">
        {review ? 'Revisar convite' : 'Adicionar usuário'}
      </h2>
      {review ? (
        <>
          <p className="text-sm text-foreground">
            Ao aceitar o convite, <strong className="font-semibold">{email.trim()}</strong> poderá entrar
            na plataforma com o acesso abaixo.
          </p>
          <AccessSummary grants={grants} catalog={catalog} />
        </>
      ) : (
        <>
          {recipients ? (
            <Select value={email} onValueChange={setEmail}>
              <Field label="E-mail do convidado" className="max-w-[420px]">
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Selecione o destinatário autorizado" />
                </SelectTrigger>
              </Field>
              <SelectContent>
                {recipients.map((address) => (
                  <SelectItem key={address} value={address}>
                    {address}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Field label="E-mail do convidado" className="max-w-[420px]">
              <Input
                type="email"
                autoFocus
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-9"
              />
            </Field>
          )}
          <GrantsEditor catalog={catalog} value={grants} onChange={setGrants} />
        </>
      )}
      <ErrorNotice error={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !email.trim()}>
          {pending ? 'Enviando…' : review ? 'Enviar convite' : 'Revisar convite'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={review ? () => setReview(false) : onClose}
        >
          {review ? 'Voltar à edição' : 'Fechar'}
        </Button>
      </div>
    </form>
  );
}

function InvitationDetail({
  invite,
  catalog,
  refresh,
  onClose,
}: {
  invite: Invitation;
  catalog: Catalog;
  refresh: () => void;
  onClose: () => void;
}) {
  const [confirm, setConfirm] = useState('');
  const { run, pending, error } = useCommand();
  const canReconcile =
    invite.status === 'uncertain' ||
    (invite.status === 'sending' && Date.now() - Date.parse(invite.last_attempt_at || '') > 300000);
  async function apply() {
    const reconcile = confirm === 'sent' || confirm === 'failed';
    await run(
      reconcile ? 'invite.reconcile' : 'invite.' + confirm,
      { id: invite.id, generation: invite.generation, ...(reconcile ? { outcome: confirm } : {}) },
      () => {
        setConfirm('');
        refresh();
      },
    );
  }
  return (
    <section className={PAINEL}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid min-w-0 gap-1">
          <h3 className="break-words text-base font-semibold text-foreground">{invite.email}</h3>
          <EstadoBadge estado={invite.status} />
        </div>
        <Button type="button" variant="ghost" size="sm" className="border-0" onClick={onClose}>
          Fechar detalhes
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Expiração {displayDate(invite.expires_at)} · Última tentativa {displayDate(invite.last_attempt_at)}
      </p>
      <AccessSummary grants={invite.proposal?.grants ?? []} catalog={catalog} />
      {invite.last_error && (
        <p className="rounded-md border border-[#efdcb2] bg-[#fff2da] px-3 py-2 text-sm text-[#795000]">
          {invite.last_error}
        </p>
      )}
      {canReconcile && (
        <p className="text-sm text-foreground">
          Confira o envio no provedor e registre o resultado antes de tentar um novo envio.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {['queued', 'failed', 'sent', 'expired'].includes(invite.status) && (
          <Button type="button" variant="outline" size="sm" onClick={() => setConfirm('resend')}>
            Reenviar
          </Button>
        )}
        {openStates.includes(invite.status) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => setConfirm('cancel')}
          >
            Cancelar convite
          </Button>
        )}
        {canReconcile && (
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirm('sent')}>
              Registrar envio confirmado
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirm('failed')}>
              Registrar falha confirmada
            </Button>
          </>
        )}
      </div>
      <ErrorNotice error={error} />
      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirm('');
        }}
        title={`${PERGUNTAS[confirm] ?? ''}${invite.email}?`}
        description={
          error ? (
            <span role="alert" className="font-medium text-destructive">
              {error}
            </span>
          ) : undefined
        }
        confirmLabel="Confirmar"
        cancelLabel="Voltar"
        tone={confirm === 'cancel' ? 'destructive' : 'default'}
        loading={pending}
        onConfirm={() => {
          if (!confirm) return;
          void apply();
        }}
      />
    </section>
  );
}

export function Invitations({
  catalog,
  recipients,
  adding,
  setAdding,
}: {
  catalog: Catalog;
  recipients?: string[];
  adding: boolean;
  setAdding: (open: boolean) => void;
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [cursor, setCursor] = useState('');
  const [aberta, setAberta] = useState('');
  const compacta = useCompactViewport();
  const query = useQuery<InvitePage>('invite.list', {
    ...(search && { search }),
    ...(status && { status }),
    ...(cursor && { cursor }),
    limit: 20,
  });

  function alternar(item: Invitation) {
    setAberta(aberta === chave(item) ? '' : chave(item));
  }

  const colunas: DataTableColumn<Invitation>[] = [
    {
      id: 'email',
      header: 'E-mail',
      kind: 'text',
      value: (i) => i.email,
      cell: (i) => <span className="break-words text-sm font-medium text-foreground">{i.email}</span>,
    },
    {
      id: 'situacao',
      header: 'Situação',
      kind: 'badge',
      value: (i) => states[i.status] ?? i.status,
      cell: (i) => <EstadoBadge estado={i.status} />,
    },
    {
      id: 'expira',
      header: 'Expira em',
      kind: 'text',
      value: (i) => i.expires_at,
      cell: (i) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          {displayDate(i.expires_at)}
        </span>
      ),
    },
    {
      id: 'criado',
      header: 'Criado em',
      kind: 'text',
      value: (i) => i.created_at,
      cell: (i) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          {displayDate(i.created_at)}
        </span>
      ),
    },
    {
      id: 'acoes',
      header: '',
      kind: 'actions',
      cell: (i) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2 text-xs"
          aria-expanded={aberta === chave(i)}
          onClick={() => alternar(i)}
        >
          {aberta === chave(i) ? 'Fechar detalhes' : 'Ver convite'}
        </Button>
      ),
    },
  ];

  const colunasCelular: DataTableColumn<Invitation>[] = [
    {
      id: 'email',
      header: 'Convite',
      kind: 'text',
      value: (i) => i.email,
      cell: (i) => (
        <div className="grid gap-1">
          <span className="break-words text-sm font-medium text-foreground">{i.email}</span>
          <EstadoBadge estado={i.status} />
          <span className="text-xs tabular-nums text-muted-foreground">
            Expira em {displayDate(i.expires_at)}
          </span>
        </div>
      ),
    },
    {
      id: 'acoes',
      header: '',
      kind: 'actions',
      width: 56,
      cell: (i) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label={`Ações do convite de ${i.email}`}
            >
              <MoreVertical className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => alternar(i)}>
              {aberta === chave(i) ? 'Fechar detalhes' : 'Ver convite'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const expandida = (query.data?.items ?? []).find((i) => chave(i) === aberta);

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">Convites</h2>
        {!adding && (
          <Button type="button" onClick={() => setAdding(true)}>
            Adicionar usuário
          </Button>
        )}
      </div>
      {adding && (
        <InviteForm
          catalog={catalog}
          recipients={recipients}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            toast.success('Convite registrado. Acompanhe a situação de envio abaixo.');
            setSearch('');
            setStatus('');
            setCursor('');
            query.refresh();
          }}
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_240px]">
        <Field label="Buscar convites">
          <Input
            type="search"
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
          <Field label="Situação do convite">
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="todas">Todas</SelectItem>
            {allStates.map((state) => (
              <SelectItem key={state} value={state}>
                {states[state]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <QueryView query={query}>
        {(data) => (
          <div className="grid min-w-0 gap-3">
            <DataTable
              data={data.items}
              columns={compacta ? colunasCelular : colunas}
              rowId={chave}
              caption="Convites"
              emptyTitle="Nenhum convite encontrado."
              emptyDescription="Os convites aparecem aqui depois do envio em Adicionar usuário."
              densityToggle={false}
              pageSize={false}
            />
            <Pager cursor={cursor} next={data.next_cursor} change={setCursor} />
          </div>
        )}
      </QueryView>
      {expandida && (
        <InvitationDetail
          key={chave(expandida)}
          invite={expandida}
          catalog={catalog}
          refresh={query.refresh}
          onClose={() => setAberta('')}
        />
      )}
    </div>
  );
}
