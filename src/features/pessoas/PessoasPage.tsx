import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { portaisCall } from '@/features/portais/api';
import {
  DataTable,
  ErrorState,
  Field,
  PageHeader,
  StatusBadge,
  useCompactViewport,
  type DataTableColumn,
} from '@/components/tua';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Pessoa = {
  id: string;
  email: string;
  role: string;
  status: string;
  criadoEm: string | null;
  ultimoAcesso: string | null;
};

const CARGO: Record<string, string> = { owner: 'Dono', admin: 'Admin', member: 'Membro' };

/** O `table { min-width: 865px }` legado de globals.css não vale para as tabelas do kit. */
const TABELA_AJUSTADA = '[&_table]:min-w-0 [&_td]:whitespace-normal [&_th]:whitespace-normal';

function dataHora(valor: string | null) {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function PessoasPage() {
  const [pessoas, setPessoas] = useState<Pessoa[] | null>(null);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [erroCarga, setErroCarga] = useState('');
  const [enviando, setEnviando] = useState(false);
  const compacta = useCompactViewport();

  const carregar = useCallback(async () => {
    setErroCarga('');
    try {
      setPessoas(await portaisCall<Pessoa[]>('pessoas.listar', {}));
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Não foi possível carregar as pessoas.');
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function adicionar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      await portaisCall<{ id: string; email: string }>('pessoas.criar', { email: email.trim(), senha });
      toast.success(`${email.trim()} adicionado como Admin. Já pode entrar com essa senha.`);
      setEmail('');
      setSenha('');
      await carregar();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Não foi possível adicionar.';
      setErro(
        /já existe|existe/i.test(msg)
          ? 'Esse e-mail já tem acesso. Use outro ou redefina a senha pelo Supabase.'
          : msg,
      );
    } finally {
      setEnviando(false);
    }
  }

  const colunasDesktop: DataTableColumn<Pessoa>[] = [
    {
      id: 'email',
      header: 'E-mail',
      kind: 'text',
      value: (p) => p.email,
      cell: (p) => <span className="break-words font-medium">{p.email}</span>,
    },
    {
      id: 'cargo',
      header: 'Cargo',
      kind: 'badge',
      value: (p) => CARGO[p.role] ?? p.role,
      cell: (p) => (
        <StatusBadge tone={p.role === 'owner' ? 'neutral' : 'info'}>{CARGO[p.role] ?? p.role}</StatusBadge>
      ),
    },
    {
      id: 'adicionado',
      header: 'Adicionado',
      kind: 'date',
      value: (p) => p.criadoEm,
      cell: (p) => <span className="whitespace-nowrap tabular-nums">{dataHora(p.criadoEm)}</span>,
    },
    {
      id: 'ultimoAcesso',
      header: 'Último acesso',
      kind: 'date',
      value: (p) => p.ultimoAcesso,
      cell: (p) => <span className="whitespace-nowrap tabular-nums">{dataHora(p.ultimoAcesso)}</span>,
    },
  ];

  const colunasCelular: DataTableColumn<Pessoa>[] = [
    {
      id: 'pessoa',
      header: 'Pessoa',
      kind: 'text',
      value: (p) => p.email,
      cell: (p) => (
        <div className="grid gap-1 [overflow-wrap:anywhere]">
          <span className="font-medium">{p.email}</span>
          <span>
            <StatusBadge tone={p.role === 'owner' ? 'neutral' : 'info'}>{CARGO[p.role] ?? p.role}</StatusBadge>
          </span>
          <span className="text-xs text-muted-foreground">adicionado {dataHora(p.criadoEm)}</span>
        </div>
      ),
    },
    {
      id: 'ultimoAcesso',
      header: 'Último acesso',
      kind: 'date',
      width: 116,
      value: (p) => p.ultimoAcesso,
      cell: (p) => <span className="whitespace-nowrap tabular-nums">{dataHora(p.ultimoAcesso)}</span>,
    },
  ];

  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="pessoas-titulo">
      <PageHeader
        titleId="pessoas-titulo"
        kicker="Acesso à plataforma"
        title="Pessoas"
        description="Quem entra na plataforma. Tudo aqui é Admin (sem permissões finas por enquanto)."
      />

      <form
        className="grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
        onSubmit={(e) => void adicionar(e)}
      >
        <Field label="E-mail">
          <Input
            type="email"
            required
            autoComplete="off"
            placeholder="pessoa@tuaseguros.com.br"
            value={email}
            onChange={(ev) => setEmail(ev.target.value)}
          />
        </Field>
        <Field label="Senha" hint="mínimo 6 caracteres">
          <Input
            type="text"
            required
            minLength={6}
            autoComplete="off"
            placeholder="mínimo 6 caracteres"
            value={senha}
            onChange={(ev) => setSenha(ev.target.value)}
          />
        </Field>
        <Button type="submit" className="h-10" disabled={enviando}>
          {enviando ? 'Adicionando…' : 'Adicionar pessoa'}
        </Button>
      </form>

      {erro && <ErrorState title="Não foi possível adicionar" error={erro} />}

      <DataTable
        data={pessoas ?? []}
        columns={compacta ? colunasCelular : colunasDesktop}
        rowId={(p) => p.id}
        loading={pessoas === null && !erroCarga}
        error={erroCarga || undefined}
        onRetry={() => void carregar()}
        emptyTitle="Ninguém na plataforma ainda"
        emptyDescription="Adicione a primeira pessoa pelo formulário acima."
        exportCsv
        exportFileName="pessoas.csv"
        pageSize={25}
        className={TABELA_AJUSTADA}
      />
    </section>
  );
}
