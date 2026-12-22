import { useId, useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { toast } from 'sonner';
import { adminCall } from './api';
import type { Catalog, Detail } from './model';
import { ErrorNotice } from './shared';
import { useCommand, useQuery } from './operations';
import {
  DataTable,
  Field,
  KpiCard,
  PageHeader,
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
import { Textarea } from '@/components/ui/textarea';

type Portfolio = { id: string; name: string; notes: string; version: number };
type EditableScope = Omit<Portfolio, 'notes'>;

const SECAO = 'grid min-w-0 gap-3';
const CARTAO = 'grid min-w-0 gap-3 rounded-lg border border-border border-l-[3px] border-l-foreground bg-card p-4';

function Notes({
  item,
  onSaved,
  onCancel,
}: {
  item: Portfolio | EditableScope;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const previous = 'notes' in item ? item.notes : undefined;
  const replacing = previous === undefined;
  const [draft, setDraft] = useState(previous ?? '');
  const [confirmed, setConfirmed] = useState(false);
  const [version] = useState(item.version);
  const confirmId = useId();
  const { run, error, pending } = useCommand();
  return (
    <form
      className={CARTAO}
      onSubmit={(e) => {
        e.preventDefault();
        if (replacing && !confirmed) return;
        void run('portfolio.edit', { id: item.id, version, notes: draft }, onSaved);
      }}
    >
      <Field
        label={`Observações de ${item.name}`}
        hint="Até 10.000 caracteres. O texto fica visível para quem tem leitura desta carteira."
      >
        <Textarea
          autoFocus
          maxLength={10000}
          rows={5}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setConfirmed(false);
          }}
        />
      </Field>
      {replacing && (
        <div className="flex items-start gap-2">
          <Checkbox
            id={confirmId}
            checked={confirmed}
            onCheckedChange={(valor) => setConfirmed(Boolean(valor))}
          />
          <label htmlFor={confirmId} className="min-w-0 text-sm font-normal leading-snug text-foreground">
            Confirmo a substituição integral das observações de {item.name}. Meu acesso permite editar sem
            consultar o conteúdo anterior.
          </label>
        </div>
      )}
      <ErrorNotice error={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || draft === previous || (replacing && !confirmed)}>
          {replacing ? 'Confirmar substituição' : 'Salvar observações'}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export function Portfolios({
  me,
  catalog,
  refreshCatalog,
}: {
  me: Detail;
  catalog: Catalog;
  refreshCatalog: () => void;
}) {
  const query = useQuery<{ items: Portfolio[]; editableOnly: EditableScope[] }>('portfolio.list');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState('');
  const [exporting, setExporting] = useState(false);
  const compacta = useCompactViewport();
  const { run, error, pending } = useCommand();
  const canExport = me.effective.some(
    (g) => g.action === 'export' && me.effective.some((r) => r.action === 'read' && r.scopeId === g.scopeId),
  );
  const carregando = !query.data && !query.error;
  const liberadas = query.data?.items ?? [];
  const somenteEdicao = query.data?.editableOnly ?? [];
  const podeEditar = (id: string) => me.effective.some((g) => g.scopeId === id && g.action === 'edit');

  async function saveExport() {
    setExporting(true);
    try {
      const { items } = await adminCall<{ items: Portfolio[] }>('portfolio.export');
      if (!items.length) {
        toast.info('Nenhuma carteira disponível para exportação.');
        return;
      }
      const csvCell = (value: string) =>
        '"' + (/^[\s]*[=+@\-\t\r]/.test(value) ? "'" : '') + value.replace(/"/g, '""') + '"';
      const csv = [['Carteira', 'Observações'], ...items.map((p) => [p.name, p.notes || ''])]
        .map((row) => row.map(csvCell).join(';'))
        .join('\r\n');
      const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'carteiras-tua.csv';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Exportação gerada com ' + items.length + ' carteira(s).');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha na exportação.');
    } finally {
      setExporting(false);
    }
  }

  const colunasLiberadas: DataTableColumn<Portfolio>[] = [
    {
      id: 'carteira',
      header: 'Carteira',
      kind: 'text',
      value: (item) => item.name,
      cell: (item) => (
        <h3 className="break-words text-sm font-semibold leading-snug text-foreground">{item.name}</h3>
      ),
    },
    {
      id: 'observacoes',
      header: 'Observações',
      kind: 'text',
      value: (item) => item.notes,
      cell: (item) => (
        <p className="max-w-[68ch] whitespace-pre-wrap break-words text-[13px] leading-relaxed text-foreground">
          {item.notes || <span className="text-muted-foreground">Sem observações.</span>}
        </p>
      ),
    },
    {
      id: 'acesso',
      header: 'Acesso',
      kind: 'badge',
      value: (item) => (podeEditar(item.id) ? 'Leitura e edição' : 'Somente leitura'),
      cell: (item) =>
        podeEditar(item.id) ? (
          <StatusBadge tone="ok">Leitura e edição</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">Somente leitura</StatusBadge>
        ),
    },
    {
      id: 'acoes',
      header: '',
      kind: 'actions',
      cell: (item) =>
        podeEditar(item.id) ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2 text-xs"
            onClick={() => setEditing(editing === item.id ? '' : item.id)}
          >
            {editing === item.id ? 'Fechar edição' : 'Editar observações'}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  const colunasLiberadasCelular: DataTableColumn<Portfolio>[] = [
    {
      id: 'carteira',
      header: 'Carteira e observações',
      kind: 'text',
      value: (item) => item.name,
      cell: (item) => (
        <div className="grid gap-1.5">
          <h3 className="break-words text-sm font-semibold leading-snug text-foreground">{item.name}</h3>
          <StatusBadge tone={podeEditar(item.id) ? 'ok' : 'neutral'} className="justify-self-start">
            {podeEditar(item.id) ? 'Leitura e edição' : 'Somente leitura'}
          </StatusBadge>
          <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-foreground">
            {item.notes || <span className="text-muted-foreground">Sem observações.</span>}
          </p>
        </div>
      ),
    },
    {
      id: 'acoes',
      header: '',
      kind: 'actions',
      width: 56,
      cell: (item) =>
        podeEditar(item.id) ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8"
                aria-label={`Ações de ${item.name}`}
              >
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setEditing(editing === item.id ? '' : item.id)}>
                {editing === item.id ? 'Fechar edição' : 'Editar observações'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  const colunasEdicao: DataTableColumn<EditableScope>[] = [
    {
      id: 'carteira',
      header: 'Carteira',
      kind: 'text',
      value: (item) => item.name,
      cell: (item) => (
        <h3 className="break-words text-sm font-semibold leading-snug text-foreground">{item.name}</h3>
      ),
    },
    {
      id: 'acesso',
      header: 'Acesso',
      kind: 'badge',
      value: () => 'Somente edição',
      cell: () => <StatusBadge tone="info">Somente edição</StatusBadge>,
    },
    {
      id: 'acoes',
      header: '',
      kind: 'actions',
      cell: (item) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2 text-xs"
          onClick={() => setEditing(editing === item.id ? '' : item.id)}
        >
          {editing === item.id ? 'Fechar edição' : 'Substituir observações'}
        </Button>
      ),
    },
  ];

  const colunasEdicaoCelular: DataTableColumn<EditableScope>[] = [
    {
      id: 'carteira',
      header: 'Carteira',
      kind: 'text',
      value: (item) => item.name,
      cell: (item) => (
        <div className="grid gap-1">
          <h3 className="break-words text-sm font-semibold leading-snug text-foreground">{item.name}</h3>
          <StatusBadge tone="info" className="justify-self-start">
            Somente edição
          </StatusBadge>
          <span className="text-xs text-muted-foreground">A observação anterior não é exibida.</span>
        </div>
      ),
    },
    {
      id: 'acoes',
      header: '',
      kind: 'actions',
      width: 56,
      cell: (item) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label={`Ações de ${item.name}`}
            >
              <MoreVertical className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(editing === item.id ? '' : item.id)}>
              {editing === item.id ? 'Fechar edição' : 'Substituir observações'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const emLeitura = liberadas.find((item) => item.id === editing);
  const emEdicao = somenteEdicao.find((item) => item.id === editing);

  return (
    <section className={SECAO} aria-labelledby="carteiras-titulo">
      <PageHeader
        titleId="carteiras-titulo"
        kicker="Carteiras · observações"
        title="Carteiras"
        description="Carteiras com leitura ou edição liberada para a sua conta. As observações ficam registradas por carteira e visíveis a quem tem leitura."
        actions={
          <>
            {canExport && (
              <Button
                type="button"
                variant="outline"
                disabled={exporting}
                onClick={() => void saveExport()}
              >
                {exporting ? 'Exportando…' : 'Exportar CSV'}
              </Button>
            )}
            {me.capabilities.owner && (
              <Button type="button" onClick={() => setCreating(!creating)}>
                {creating ? 'Fechar cadastro' : 'Criar carteira'}
              </Button>
            )}
          </>
        }
      />

      <div className={me.capabilities.owner ? 'grid gap-3 sm:grid-cols-3' : 'grid gap-3 sm:grid-cols-2'}>
        {me.capabilities.owner && (
          <KpiCard
            label="Carteiras cadastradas"
            value={catalog.scopes.length}
            hint="catálogo da TUA"
            loading={carregando}
          />
        )}
        <KpiCard
          label="Com leitura liberada"
          value={liberadas.length}
          hint="mostram as observações"
          tone="ok"
          loading={carregando}
        />
        <KpiCard
          label="Somente edição"
          value={somenteEdicao.length}
          hint="sem leitura do conteúdo anterior"
          tone="info"
          loading={carregando}
        />
      </div>

      {creating && (
        <form
          className={CARTAO}
          onSubmit={(e) => {
            e.preventDefault();
            void run('scope.create', { name: name.trim() }, () => {
              setName('');
              setCreating(false);
              toast.success('Carteira criada. As permissões podem ser atribuídas na ficha do usuário.');
              query.refresh();
              refreshCatalog();
            });
          }}
        >
          <h2 className="text-base font-semibold text-foreground">Nova carteira</h2>
          <Field label="Nome da carteira" className="max-w-[420px]">
            <Input
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9"
            />
          </Field>
          <ErrorNotice error={error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !name.trim()}>
              Salvar carteira
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setCreating(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}

      {me.capabilities.owner && (
        <details className="rounded-lg border border-border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-foreground">
            Carteiras cadastradas ({catalog.scopes.length})
          </summary>
          <ul className="mt-3 grid list-disc gap-1 pl-5 text-sm text-foreground">
            {catalog.scopes.map((s) => (
              <li key={s.id} className="break-words">
                {s.name}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className={SECAO}>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">Carteiras com leitura liberada</h2>
        <DataTable
          data={liberadas}
          columns={compacta ? colunasLiberadasCelular : colunasLiberadas}
          rowId={(item) => item.id}
          caption="Carteiras com leitura liberada"
          loading={carregando}
          error={query.error || undefined}
          onRetry={query.refresh}
          emptyTitle="Nenhuma carteira disponível para leitura."
          emptyDescription="Peça ao gestor uma concessão de leitura para ver as observações."
          densityToggle={false}
          pageSize={false}
        />
        {emLeitura && (
          <Notes
            key={emLeitura.id}
            item={emLeitura}
            onCancel={() => setEditing('')}
            onSaved={() => {
              setEditing('');
              toast.success('Observações salvas.');
              query.refresh();
            }}
          />
        )}
      </div>

      {somenteEdicao.length > 0 && (
        <div className={SECAO}>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Carteiras com permissão somente de edição
          </h2>
          <DataTable
            data={somenteEdicao}
            columns={compacta ? colunasEdicaoCelular : colunasEdicao}
            rowId={(item) => item.id}
            caption="Carteiras com permissão somente de edição"
            emptyTitle="Nenhuma carteira com edição sem leitura."
            densityToggle={false}
            pageSize={false}
          />
          {emEdicao && (
            <Notes
              key={emEdicao.id}
              item={emEdicao}
              onCancel={() => setEditing('')}
              onSaved={() => {
                setEditing('');
                toast.success('Observações substituídas.');
                query.refresh();
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}
