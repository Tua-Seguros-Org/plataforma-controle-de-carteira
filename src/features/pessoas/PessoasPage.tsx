import { useCallback, useEffect, useState } from 'react';
import { portaisCall } from '@/features/portais/api';
import './pessoas.css';

type Pessoa = {
  id: string;
  email: string;
  role: string;
  status: string;
  criadoEm: string | null;
  ultimoAcesso: string | null;
};

const CARGO: Record<string, string> = { owner: 'Dono', admin: 'Admin', member: 'Membro' };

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
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setPessoas(await portaisCall<Pessoa[]>('pessoas.listar', {}));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar as pessoas.');
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function adicionar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro('');
    setAviso('');
    setEnviando(true);
    try {
      await portaisCall<{ id: string; email: string }>('pessoas.criar', { email: email.trim(), senha });
      setAviso(`${email.trim()} adicionado como Admin. Já pode entrar com essa senha.`);
      setEmail('');
      setSenha('');
      await carregar();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Não foi possível adicionar.';
      setErro(/já existe|existe/i.test(msg) ? 'Esse e-mail já tem acesso. Use outro ou redefina a senha pelo Supabase.' : msg);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="pessoas" aria-labelledby="pessoas-titulo">
      <header className="pessoas-head">
        <p className="pessoas-kicker">Acesso à plataforma</p>
        <h1 id="pessoas-titulo">Pessoas</h1>
        <p className="pessoas-sub">Quem entra na plataforma. Tudo aqui é Admin (sem permissões finas por enquanto).</p>
      </header>

      <form className="pessoas-form" onSubmit={(e) => void adicionar(e)}>
        <label>
          <span>E-mail</span>
          <input
            type="email"
            required
            autoComplete="off"
            placeholder="pessoa@tuaseguros.com.br"
            value={email}
            onChange={(ev) => setEmail(ev.target.value)}
          />
        </label>
        <label>
          <span>Senha</span>
          <input
            type="text"
            required
            minLength={6}
            autoComplete="off"
            placeholder="mínimo 6 caracteres"
            value={senha}
            onChange={(ev) => setSenha(ev.target.value)}
          />
        </label>
        <button type="submit" disabled={enviando}>
          {enviando ? 'Adicionando…' : 'Adicionar pessoa'}
        </button>
      </form>

      {erro && (
        <div className="adm-error" role="alert">
          <p>{erro}</p>
        </div>
      )}
      {aviso && (
        <p className="pessoas-ok" role="status">
          {aviso}
        </p>
      )}

      {pessoas === null ? (
        <p className="pessoas-muted">Carregando…</p>
      ) : (
        <div className="pessoas-tabela">
          <table>
            <thead>
              <tr>
                <th>E-mail</th>
                <th>Cargo</th>
                <th>Adicionado</th>
                <th>Último acesso</th>
              </tr>
            </thead>
            <tbody>
              {pessoas.map((p) => (
                <tr key={p.id}>
                  <td>{p.email}</td>
                  <td>{CARGO[p.role] ?? p.role}</td>
                  <td>{dataHora(p.criadoEm)}</td>
                  <td>{dataHora(p.ultimoAcesso)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
