import { useCallback, useEffect, useMemo, useState } from 'react';
import { portaisCall } from '@/features/portais/api';
import './logs.css';

type Evento = {
  em: string;
  origem: string;
  acao: string;
  campos: string[];
  detalhe: string;
  ator: string | null;
  cliente: string;
  usuario: string;
  urlId: string | null;
  portal: string | null;
  situacao: string;
};

type Tom = 'ok' | 'alerta' | 'erro' | 'info';

function horaEvento(valor: string) {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return valor;
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
}

function lerResultado(detalhe: string): { resultado: string; motivo: string } {
  const [primeiro, ...resto] = (detalhe || '').split(':');
  return { resultado: (primeiro || '').trim(), motivo: resto.join(':').trim() };
}

function descrever(e: Evento): { texto: string; detalhe: string; tom: Tom; rotulo: string } {
  const perfil = e.usuario ? `perfil ${e.usuario}` : 'perfil sem usuário';
  const onde = [e.portal, e.cliente].filter(Boolean).join(' · ');
  if (e.acao === 'resultado_login') {
    const { resultado, motivo } = lerResultado(e.detalhe);
    const base = `${perfil}${onde ? ` — ${onde}` : ''}`;
    if (resultado === 'logado') return { texto: `Logou no ${base}`, detalhe: motivo, tom: 'ok', rotulo: 'login' };
    if (resultado === 'recusado')
      return { texto: `Não logou no ${base}: credencial desatualizada (senha/usuário recusados pelo portal)`, detalhe: motivo, tom: 'erro', rotulo: 'login' };
    if (resultado === 'impedido')
      return { texto: `Não logou no ${base}: portal bloqueou (impedido)`, detalhe: motivo, tom: 'alerta', rotulo: 'login' };
    if (resultado === 'dados_pendentes')
      return { texto: `Não logou no ${base}: faltam dados`, detalhe: motivo, tom: 'alerta', rotulo: 'login' };
    if (resultado === 'erro')
      return { texto: `Falha ao logar no ${base}`, detalhe: motivo, tom: 'erro', rotulo: 'login' };
    return { texto: `Sem confirmação de login no ${base}`, detalhe: motivo, tom: 'info', rotulo: 'login' };
  }
  if (e.acao === 'editar')
    return {
      texto: `${e.ator ?? 'plataforma'} editou o ${perfil}${e.campos?.length ? ` (${e.campos.join(', ')})` : ''}`,
      detalhe: onde,
      tom: 'info',
      rotulo: 'edição',
    };
  if (e.acao === 'criar')
    return { texto: `${e.ator ?? 'plataforma'} criou o acesso do ${perfil}`, detalhe: onde, tom: 'info', rotulo: 'edição' };
  if (e.acao === 'pedir_teste')
    return { texto: `${e.ator ?? 'plataforma'} pediu teste para o ${perfil}`, detalhe: onde, tom: 'info', rotulo: 'edição' };
  if (e.acao === 'importar')
    return { texto: `Acesso importado da planilha: ${perfil}`, detalhe: onde, tom: 'info', rotulo: 'sistema' };
  return { texto: e.acao, detalhe: e.detalhe, tom: 'info', rotulo: e.origem };
}

const TIPOS = [
  { id: 'login', label: 'Login' },
  { id: 'edicao', label: 'Edições e pedidos' },
  { id: 'sistema', label: 'Importação' },
  { id: '', label: 'Tudo' },
] as const;

export function LogsPage() {
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [tipo, setTipo] = useState<string>('login');
  const [busca, setBusca] = useState('');
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const lista = await portaisCall<Evento[]>('eventos', {
        tipo: tipo || undefined,
        busca: busca.trim() || undefined,
        limite: 300,
      });
      setEventos(lista);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os logs.');
    }
  }, [tipo, busca]);

  useEffect(() => {
    const t = window.setTimeout(() => void carregar(), 250);
    return () => window.clearTimeout(t);
  }, [carregar]);

  const linhas = useMemo(() => (eventos ?? []).map((e) => ({ e, ...descrever(e) })), [eventos]);

  return (
    <section className="logs" aria-labelledby="logs-titulo">
      <header className="logs-head">
        <div>
          <p className="logs-kicker">Atividade · acessos aos portais</p>
          <h1 id="logs-titulo">Logs da aplicação</h1>
          <p className="logs-sub">
            O que aconteceu na plataforma: quem logou em qual perfil, o que foi editado e o que entrou por importação.
          </p>
        </div>
      </header>

      <div className="logs-filtros">
        <label>
          <span>Tipo</span>
          <select value={tipo} onChange={(ev) => setTipo(ev.target.value)}>
            {TIPOS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="logs-busca">
          <span>Buscar</span>
          <input
            type="search"
            placeholder="Perfil, portal ou cliente"
            value={busca}
            onChange={(ev) => setBusca(ev.target.value)}
          />
        </label>
      </div>

      {erro && (
        <div className="adm-error" role="alert">
          <p>{erro}</p>
        </div>
      )}

      {eventos === null ? (
        <p className="logs-muted">Carregando os logs…</p>
      ) : linhas.length === 0 ? (
        <p className="logs-vazio">Nenhum evento encontrado nesse filtro.</p>
      ) : (
        <ol className="logs-feed" aria-live="polite">
          {linhas.map(({ e, texto, detalhe, tom, rotulo }, i) => (
            <li key={`${e.em}-${i}`} className={`logs-item logs-${tom}`}>
              <time>{horaEvento(e.em)}</time>
              <span className="logs-tag">{rotulo}</span>
              <span className="logs-texto">
                {texto}
                {detalhe && <small>{detalhe}</small>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
