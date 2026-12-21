import { useCallback, useEffect, useMemo, useState } from 'react';
import { portaisCall, SITUACOES, type Acesso, type HistoricoItem, type PortalUrl } from './api';
import './portais.css';

type Rascunho = {
  cliente: string;
  url: string;
  codigoEmpresa: string;
  usuario: string;
  senha: string;
  ativo: boolean;
};

const PENDENTES = new Set(['recusado', 'impedido', 'inconclusivo', 'dados_pendentes', 'erro']);

function dataCurta(valor: string | null) {
  if (!valor) return '—';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return '—';
  return data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function rotuloSituacao(id: string) {
  return SITUACOES.find((s) => s.id === id)?.label ?? id;
}

function rascunhoDe(item: Acesso): Rascunho {
  return {
    cliente: item.cliente,
    url: item.url,
    codigoEmpresa: item.codigoEmpresa,
    usuario: item.usuario,
    senha: item.senha,
    ativo: item.ativo,
  };
}

function normaliza(valor: string) {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function PortaisPage() {
  const [urls, setUrls] = useState<PortalUrl[]>([]);
  const [todos, setTodos] = useState<Acesso[] | null>(null);
  const [busca, setBusca] = useState('');
  const [filtroUrl, setFiltroUrl] = useState('');
  const [filtroSituacao, setFiltroSituacao] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [editando, setEditando] = useState<Acesso | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [historico, setHistorico] = useState<{ acesso: Acesso; itens: HistoricoItem[] } | null>(null);
  const [verSenha, setVerSenha] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const [lista, portais] = await Promise.all([
        portaisCall<Acesso[]>('acessos.listar', {}),
        portaisCall<PortalUrl[]>('urls.listar'),
      ]);
      setTodos(lista);
      setUrls(portais);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os acessos.');
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const urlNome = useMemo(() => new Map(urls.map((u) => [u.id, u.nome])), [urls]);

  const contagem = useMemo(() => {
    const base: Record<string, number> = {};
    for (const item of todos ?? []) base[item.situacaoLogin] = (base[item.situacaoLogin] ?? 0) + 1;
    return base;
  }, [todos]);

  const total = todos?.length ?? 0;
  const confirmados = contagem.logado ?? 0;
  const naoTestados = contagem.nao_testado ?? 0;
  const alertas = total - confirmados - naoTestados;
  const pct = (n: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : '0%');

  const lista = useMemo(() => {
    if (!todos) return [];
    const termo = normaliza(busca.trim());
    return todos.filter((item) => {
      if (filtroUrl === 'sem_url' && item.urlId) return false;
      if (filtroUrl && filtroUrl !== 'sem_url' && item.urlId !== filtroUrl) return false;
      if (filtroSituacao === 'pendencia' && !PENDENTES.has(item.situacaoLogin)) return false;
      if (filtroSituacao && filtroSituacao !== 'pendencia' && item.situacaoLogin !== filtroSituacao) return false;
      if (!termo) return true;
      const alvo = normaliza(
        [item.cliente, item.usuario, item.codigoEmpresa, item.urlId ? urlNome.get(item.urlId) ?? '' : '']
          .join(' '),
      );
      return alvo.includes(termo);
    });
  }, [todos, busca, filtroUrl, filtroSituacao, urlNome]);

  const temFiltro = Boolean(busca.trim() || filtroUrl || filtroSituacao);
  function limparFiltros() {
    setBusca('');
    setFiltroUrl('');
    setFiltroSituacao('');
  }

  async function enviarGalt() {
    setEnviando(true);
    setErro('');
    try {
      const r = await portaisCall<{ enviados: number }>('acessos.enviar_galt', {});
      setAviso(`${r.enviados} acesso(s) pendente(s) enviados para o Galt resolver. O resultado volta no status de cada acesso e nos Logs.`);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar as pendências.');
    } finally {
      setEnviando(false);
    }
  }

  async function pedirTeste(item: Acesso) {
    setOcupado(true);
    setAviso('');
    try {
      await portaisCall('acessos.testar', { id: item.id });
      setAviso(`Teste pedido para ${item.cliente || item.usuario || 'o acesso'}.`);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível pedir o teste.');
    } finally {
      setOcupado(false);
    }
  }

  async function salvar() {
    if (!editando || !rascunho) return;
    setOcupado(true);
    setErro('');
    try {
      await portaisCall('acessos.salvar', { id: editando.id, versao: editando.versao, ...rascunho });
      setEditando(null);
      setRascunho(null);
      setAviso('Acesso salvo. Se a senha ou o usuário mudou, o próximo login valida a credencial.');
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setOcupado(false);
    }
  }

  async function abrirHistorico(item: Acesso) {
    setOcupado(true);
    try {
      const itens = await portaisCall<HistoricoItem[]>('acessos.historico', { id: item.id });
      setHistorico({ acesso: item, itens });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir o histórico.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="portais" aria-labelledby="portais-titulo">
      <header className="portais-head">
        <div>
          <p className="portais-kicker">Operação D-10 · credenciais</p>
          <h1 id="portais-titulo">Acessos aos portais</h1>
          <p className="portais-sub">
            Credenciais das operadoras usadas na conferência. Edição direto na plataforma; o login é validado pelo
            worker.
          </p>
        </div>
        <div className="portais-head-acao">
          <button
            type="button"
            className="portais-galt"
            disabled={enviando || total === 0 || confirmados === total}
            onClick={() => void enviarGalt()}
          >
            {enviando ? 'Enviando…' : 'Enviar pendências para o Galt'}
          </button>
        </div>
      </header>

      <div className="portais-kpis">
        <article className="portais-kpi">
          <span>Total de acessos</span>
          <strong>{total}</strong>
          <small>{urls.length} portais</small>
        </article>
        <article className="portais-kpi portais-kpi-ok">
          <span>Login confirmado</span>
          <strong>{confirmados}</strong>
          <small>{pct(confirmados)} do total</small>
        </article>
        <article className="portais-kpi portais-kpi-warn">
          <span>Com pendência</span>
          <strong>{alertas}</strong>
          <small>recusa, bloqueio ou dado faltando</small>
        </article>
        <article className="portais-kpi">
          <span>Não testados</span>
          <strong>{naoTestados}</strong>
          <small>{pct(naoTestados)} do total</small>
        </article>
      </div>

      {total > 0 && (
        <div
          className="portais-cobertura"
          role="img"
          aria-label={`Cobertura: ${confirmados} confirmados, ${alertas} com pendência, ${naoTestados} não testados`}
        >
          <span className="portais-seg portais-seg-ok" style={{ width: `${(confirmados / total) * 100}%` }} />
          <span className="portais-seg portais-seg-warn" style={{ width: `${(alertas / total) * 100}%` }} />
          <span className="portais-seg portais-seg-mute" style={{ width: `${(naoTestados / total) * 100}%` }} />
        </div>
      )}

      <div className="portais-portais" aria-label="Portais">
        {urls.map((u) => {
          const pctLogados = u.acessos > 0 ? Math.round((u.logados / u.acessos) * 100) : 0;
          const ativo = filtroUrl === u.id;
          return (
            <button
              key={u.id}
              type="button"
              className={`portais-portal${ativo ? ' is-active' : ''}`}
              aria-pressed={ativo}
              title={u.operadora || u.nome}
              onClick={() => setFiltroUrl(ativo ? '' : u.id)}
            >
              <span className="portais-portal-id">{u.id}</span>
              <span className="portais-portal-nome">{u.nome}</span>
              <span className="portais-portal-num">
                {u.logados}/{u.acessos}
              </span>
              <span className="portais-portal-bar" aria-hidden="true">
                <i style={{ width: `${pctLogados}%` }} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="portais-filtros">
        <label className="portais-busca">
          <span>Buscar</span>
          <input
            type="search"
            value={busca}
            placeholder="Cliente, usuário, código ou portal"
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <label>
          <span>Situação do login</span>
          <select value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value)}>
            <option value="">Todas</option>
            <option value="pendencia">Com pendência</option>
            {SITUACOES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {temFiltro && (
          <button type="button" className="portais-limpar" onClick={limparFiltros}>
            Limpar filtros
          </button>
        )}
      </div>

      {erro && (
        <div className="adm-error" role="alert">
          <p>{erro}</p>
        </div>
      )}
      {aviso && (
        <p className="adm-notice" role="status">
          {aviso}
        </p>
      )}

      {editando && rascunho && (
        <form
          className="portais-edicao"
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <div className="portais-edicao-head">
            <h2>Editar acesso</h2>
            <button
              type="button"
              className="portais-fechar"
              disabled={ocupado}
              onClick={() => {
                setEditando(null);
                setRascunho(null);
              }}
            >
              Fechar
            </button>
          </div>
          <p className="portais-muted">
            {editando.origemAba ? `${editando.origemAba} · linha ${editando.origemLinha}` : 'Cadastro manual'}
          </p>
          <div className="portais-campos">
            <label>
              Cliente
              <input
                value={rascunho.cliente}
                maxLength={300}
                onChange={(e) => setRascunho({ ...rascunho, cliente: e.target.value })}
              />
            </label>
            <label>
              URL de login
              <input
                value={rascunho.url}
                maxLength={2048}
                onChange={(e) => setRascunho({ ...rascunho, url: e.target.value })}
              />
            </label>
            <label>
              Código da empresa
              <input
                value={rascunho.codigoEmpresa}
                maxLength={200}
                onChange={(e) => setRascunho({ ...rascunho, codigoEmpresa: e.target.value })}
              />
            </label>
            <label>
              Usuário
              <input
                value={rascunho.usuario}
                maxLength={300}
                onChange={(e) => setRascunho({ ...rascunho, usuario: e.target.value })}
              />
            </label>
            <label>
              Senha
              <input
                value={rascunho.senha}
                maxLength={300}
                onChange={(e) => setRascunho({ ...rascunho, senha: e.target.value })}
              />
            </label>
            <label className="portais-check">
              <input
                type="checkbox"
                checked={rascunho.ativo}
                onChange={(e) => setRascunho({ ...rascunho, ativo: e.target.checked })}
              />
              Ativo (entra nas rodadas de login)
            </label>
          </div>
          <div className="portais-acoes">
            <button type="submit" className="portais-primario" disabled={ocupado}>
              Salvar acesso
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => {
                setEditando(null);
                setRascunho(null);
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {historico && (
        <div className="portais-historico">
          <div className="portais-edicao-head">
            <h2>Histórico · {historico.acesso.cliente || historico.acesso.usuario}</h2>
            <button type="button" className="portais-fechar" onClick={() => setHistorico(null)}>
              Fechar
            </button>
          </div>
          {historico.itens.length === 0 ? (
            <p className="portais-muted">Sem registros.</p>
          ) : (
            <ul>
              {historico.itens.map((h, i) => (
                <li key={i}>
                  <strong>{h.acao}</strong>
                  <span>
                    {dataCurta(h.em)} · {h.origem}
                    {h.campos.length > 0 && ` · ${h.campos.join(', ')}`}
                    {h.detalhe && ` · ${h.detalhe}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {todos === null ? (
        <p className="portais-muted" role="status">
          Carregando acessos…
        </p>
      ) : lista.length === 0 ? (
        <p className="portais-vazio">Nenhum acesso encontrado com esses filtros.</p>
      ) : (
        <div className="portais-tabela">
          <table>
            <caption className="portais-caption">
              {lista.length} de {total} acessos
              {temFiltro ? ' (filtro ativo)' : ''}
            </caption>
            <thead>
              <tr>
                <th scope="col">Cliente</th>
                <th scope="col">Portal</th>
                <th scope="col">Usuário / código</th>
                <th scope="col">Senha</th>
                <th scope="col">Login</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((item) => (
                <tr key={item.id} className={item.ativo ? undefined : 'is-inativo'}>
                  <td className="portais-col-cliente">
                    <span className="portais-cliente-nome" title={item.cliente}>
                      {item.cliente || '—'}
                    </span>
                    {!item.ativo && <em className="portais-tag">inativo</em>}
                  </td>
                  <td>
                    {item.urlId ? (
                      <span className="portais-portal-ref" title={`${item.urlId} ${urlNome.get(item.urlId) ?? ''} · ${item.url}`}>
                        <b>{item.urlId}</b> {urlNome.get(item.urlId) ?? ''}
                      </span>
                    ) : (
                      <span className="portais-muted">sem portal</span>
                    )}
                  </td>
                  <td>
                    <span>{item.usuario || '—'}</span>
                    {item.codigoEmpresa && <div className="portais-url">cód. {item.codigoEmpresa}</div>}
                  </td>
                  <td className="portais-col-senha">
                    <code>{verSenha === item.id ? item.senha : '••••••'}</code>
                    <button
                      type="button"
                      className="portais-link"
                      onClick={() => setVerSenha(verSenha === item.id ? null : item.id)}
                    >
                      {verSenha === item.id ? 'ocultar' : 'ver'}
                    </button>
                  </td>
                  <td className="portais-col-login">
                    <span className={`portais-badge portais-${item.situacaoLogin}`}>
                      {rotuloSituacao(item.situacaoLogin)}
                    </span>
                    {item.detalheLogin && <div className="portais-detalhe">{item.detalheLogin}</div>}
                    {item.testePedidoEm && (
                      <div className="portais-url">teste pedido {dataCurta(item.testePedidoEm)}</div>
                    )}
                    {item.testadoEm && <div className="portais-url">testado {dataCurta(item.testadoEm)}</div>}
                  </td>
                  <td className="portais-col-acoes">
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={() => {
                        setEditando(item);
                        setRascunho(rascunhoDe(item));
                        setHistorico(null);
                      }}
                    >
                      Editar
                    </button>
                    <button type="button" disabled={ocupado} onClick={() => void abrirHistorico(item)}>
                      Histórico
                    </button>
                    <button
                      type="button"
                      title="Pedir teste de login deste acesso"
                      disabled={ocupado}
                      onClick={() => void pedirTeste(item)}
                    >
                      Testar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
