import { useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { displayDate, type Page, type Person } from './model';
import { Pager, QueryView } from './shared';
import { useQuery } from './operations';
import {
  DataTable,
  ErrorState,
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

type Event = {
  id: string;
  actorId: string;
  userId?: string;
  operation: string;
  details: unknown;
  createdAt: string;
};
const operations: Record<string, string> = {
  'invite.create': 'Convite criado',
  'invite.resend': 'Reenvio de convite',
  'invite.cancel': 'Convite cancelado',
  'invite.accept': 'Convite aceito',
  'invite.reconcile': 'Conferência de entrega',
  'user.status': 'Situação do vínculo',
  'user.grants': 'Permissões alteradas',
  'user.mandate': 'Mandato alterado',
  'profile.save': 'Perfil salvo',
  'transfer.propose': 'Titularidade proposta',
  'transfer.accept': 'Titularidade aceita',
  'transfer.cancel': 'Transferência cancelada',
  'scope.create': 'Carteira criada',
  'portfolio.edit': 'Carteira editada',
  'portfolio.export': 'Carteiras exportadas',
};
const labels: Record<string, string> = {
  before: 'Antes',
  after: 'Depois',
  status: 'Situação',
  version: 'Versão',
  userId: 'Usuário',
  scopeId: 'Carteira',
  profileId: 'Perfil',
  action: 'Ação',
  name: 'Nome',
  affected: 'Usuários afetados',
  grants: 'Concessões',
  actions: 'Ações',
  scopes: 'Carteiras',
  members: 'Membros',
  email: 'E-mail',
  auditor: 'Auditoria',
  added: 'Adicionados',
  removed: 'Removidos',
};
const PAINEL =
  'grid min-w-0 gap-3 rounded-lg border border-border border-l-[3px] border-l-foreground bg-card p-4';

function Values({ value }: { value: unknown }) {
  if (value == null) return <>—</>;
  if (Array.isArray(value))
    return value.length ? (
      <ul className="list-disc pl-5 text-sm">
        {value.map((v, i) => (
          <li key={i} className="break-words">
            <Values value={v} />
          </li>
        ))}
      </ul>
    ) : (
      <>Nenhum</>
    );
  if (typeof value === 'object')
    return (
      <dl className="grid gap-1.5 text-sm">
        {Object.entries(value).map(([k, v]) => (
          <div key={k} className="border-l-2 border-border pl-2.5">
            <dt className="font-semibold text-foreground">{labels[k] || k}</dt>
            <dd className="break-words text-foreground">
              <Values value={v} />
            </dd>
          </div>
        ))}
      </dl>
    );
  return <>{typeof value === 'boolean' ? (value ? 'Sim' : 'Não') : String(value)}</>;
}
function boundary(value: string, end: boolean) {
  if (!value) return undefined;
  return new Date(value + (end ? 'T23:59:59.999' : 'T00:00:00')).toISOString();
}
export function Audit() {
  const [personSearch, setPersonSearch] = useState('');
  const [userId, setUserId] = useState('');
  const [operation, setOperation] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [cursor, setCursor] = useState('');
  const [aberto, setAberto] = useState('');
  const compacta = useCompactViewport();
  const members = useQuery<Page<Person>>('users.list', { search: personSearch, limit: 50 });
  const valid = !from || !to || from <= to;
  const query = useQuery<Page<Event>>(
    'audit.list',
    {
      ...(userId && { userId }),
      ...(operation && { operation }),
      from: boundary(from, false),
      to: boundary(to, true),
      ...(cursor && { cursor }),
      limit: 25,
    },
    valid,
  );
  function identity(id?: string) {
    const person = members.data?.items.find((p) => p.id === id);
    return person?.email || id || '—';
  }
  const rotulo = (event: Event) => operations[event.operation] || event.operation;

  const colunas: DataTableColumn<Event>[] = [
    {
      id: 'quando',
      header: 'Quando',
      kind: 'date',
      value: (e) => e.createdAt,
      cell: (e) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          {displayDate(e.createdAt)}
        </span>
      ),
    },
    {
      id: 'operacao',
      header: 'Operação',
      kind: 'text',
      value: rotulo,
      cell: (e) => <span className="break-words text-sm font-medium text-foreground">{rotulo(e)}</span>,
    },
    {
      id: 'pessoa',
      header: 'Pessoa',
      kind: 'text',
      value: (e) => (e.userId ? identity(e.userId) : ''),
      cell: (e) => (
        <span className="break-words text-sm text-foreground">{e.userId ? identity(e.userId) : '—'}</span>
      ),
    },
    {
      id: 'responsavel',
      header: 'Responsável',
      kind: 'text',
      value: (e) => identity(e.actorId),
      cell: (e) => <span className="break-words text-sm text-foreground">{identity(e.actorId)}</span>,
    },
    {
      id: 'detalhes',
      header: '',
      kind: 'actions',
      cell: (e) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2 text-xs"
          aria-expanded={aberto === e.id}
          onClick={() => setAberto(aberto === e.id ? '' : e.id)}
        >
          {aberto === e.id ? 'Fechar detalhes' : 'Ver detalhes'}
        </Button>
      ),
    },
  ];

  const colunasCelular: DataTableColumn<Event>[] = [
    {
      id: 'evento',
      header: 'Evento',
      kind: 'text',
      value: rotulo,
      cell: (e) => (
        <div className="grid gap-0.5">
          <span className="break-words text-sm font-medium text-foreground">{rotulo(e)}</span>
          <span className="text-xs tabular-nums text-muted-foreground">{displayDate(e.createdAt)}</span>
          <span className="break-words text-xs text-foreground">Responsável: {identity(e.actorId)}</span>
          {e.userId && (
            <span className="break-words text-xs text-foreground">Pessoa: {identity(e.userId)}</span>
          )}
        </div>
      ),
    },
    {
      id: 'detalhes',
      header: '',
      kind: 'actions',
      width: 56,
      cell: (e) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label={`Detalhes de ${rotulo(e)} em ${displayDate(e.createdAt)}`}
            >
              <MoreVertical className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setAberto(aberto === e.id ? '' : e.id)}>
              {aberto === e.id ? 'Fechar detalhes' : 'Ver detalhes'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const selecionado = query.data?.items.find((e) => e.id === aberto);

  return (
    <div className="grid min-w-0 gap-3">
      <h2 className="text-xl font-semibold tracking-tight text-foreground">Histórico de acesso</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Buscar pessoa">
          <Input
            type="search"
            value={personSearch}
            className="h-9"
            onChange={(e) => {
              setPersonSearch(e.target.value);
              setUserId('');
              setCursor('');
            }}
          />
        </Field>
        <Select
          value={userId || 'todas'}
          onValueChange={(valor) => {
            setUserId(valor === 'todas' ? '' : valor);
            setCursor('');
          }}
        >
          <Field label="Pessoa">
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="todas">Todas no meu alcance</SelectItem>
            {(members.data?.items ?? []).map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={operation || 'todas'}
          onValueChange={(valor) => {
            setOperation(valor === 'todas' ? '' : valor);
            setCursor('');
          }}
        >
          <Field label="Operação">
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="todas">Todas</SelectItem>
            {Object.entries(operations).map(([id, name]) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Field label="Início">
          <Input
            type="date"
            max={to || undefined}
            value={from}
            className="h-9"
            onChange={(e) => {
              setFrom(e.target.value);
              setCursor('');
            }}
          />
        </Field>
        <Field label="Fim">
          <Input
            type="date"
            min={from || undefined}
            value={to}
            className="h-9"
            onChange={(e) => {
              setTo(e.target.value);
              setCursor('');
            }}
          />
        </Field>
      </div>
      {members.error && (
        <ErrorState
          title="Não foi possível carregar as pessoas"
          error={members.error}
          onRetry={members.refresh}
          retryLabel="Recarregar pessoas"
        />
      )}
      {!valid ? (
        <ErrorState title="Período inválido" description="O fim deve ser igual ou posterior ao início." />
      ) : (
        <QueryView query={query}>
          {(page) => (
            <div className="grid min-w-0 gap-3">
              <DataTable
                data={page.items}
                columns={compacta ? colunasCelular : colunas}
                rowId={(e) => e.id}
                caption="Histórico de acesso"
                emptyTitle="Nenhum evento encontrado."
                emptyDescription="Ajuste o período, a pessoa ou a operação para ver outros eventos."
                densityToggle={false}
                pageSize={false}
                exportCsv
                exportFileName="historico-acessos.csv"
              />
              <Pager cursor={cursor} next={page.nextCursor} change={setCursor} />
            </div>
          )}
        </QueryView>
      )}
      {selecionado && (
        <section className={PAINEL}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="grid gap-0.5">
              <h3 className="break-words text-base font-semibold text-foreground">{rotulo(selecionado)}</h3>
              <p className="text-xs tabular-nums text-muted-foreground">
                {displayDate(selecionado.createdAt)}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="border-0"
              onClick={() => setAberto('')}
            >
              Fechar
            </Button>
          </div>
          <p className="break-words text-sm text-foreground">
            Responsável: {identity(selecionado.actorId)}
          </p>
          {selecionado.userId && (
            <p className="break-words text-sm text-foreground">
              Pessoa: {identity(selecionado.userId)}
            </p>
          )}
          <Values value={selecionado.details} />
        </section>
      )}
    </div>
  );
}
