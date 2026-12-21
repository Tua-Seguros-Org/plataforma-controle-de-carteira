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

export function PortaisPage() {
  const [urls, setUrls] = useState<PortalUrl[]>([]);
  const [acessos, setAcessos] = useState<Acesso[] | null>(null);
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

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const args: Record<string, unknown> = {};
      if (busca.trim()) args.busca = busca.trim();
      if (filtroUrl) args.urlId = filtroUrl;
      if (filtroSituacao) args.situacao = filtroSituacao;
      const [lista, portais] = await Promise.all([
        portaisCall<Acesso[]>('acessos.listar', args),
        portaisCall<PortalUrl[]>('urls.listar'),
      ]);
      setAcessos(lista);
      setUrls(portais);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os acessos.');
    }
  }, [busca, filtroUrl, filtroSituacao]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const contagem = useMemo(() => {
    const base: Record<string, number> = {};
    for (const item of acessos ?? []) base[item.situacaoLogin] = (base[item.situacaoLogin] ?? 0) + 1;
    return base;
  }, [acessos]);

  const total = acessos?.length ?? 0;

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
      <header className="portais-topo">
        <div>
          <h1 id="portais-titulo">Acessos aos portais</h1>
          <p className="adm-muted">
            Credenciais das operadoras usadas na conferência do D-10. Edição direto na plataforma; o
            resultado do login é atualizado pelo worker.
          </p>
        </div>
      </header>

      <div className="portais-resumo" aria-label="Resumo por situação de login">
        <div className="portais-cartao">
          <span>Total</span>
          <strong>{total}</strong>
        </div>
        {SITUACOES.map((s) => (
          <div key={s.id} className={`portais-cartao portais-${s.id}`}>
            <span>{s.label}</span>
            <strong>{contagem[s.id] ?? 0}</strong>
          </div>
        ))}
      </div>

      <div className="adm-toolbar portais-filtros">
        <label>
          Buscar
          <input
            type="search"
            value={busca}
            placeholder="Cliente, usuário ou código da empresa"
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <label>
          Portal
          <select value={filtroUrl} onChange={(e) => setFiltroUrl(e.target.value)}>
            <option value="">Todos os portais</option>
            {urls.map((u) => (
              <option key={u.id} value={u.id}>
                {u.id} · {u.nome} ({u.acessos})
              </option>
            ))}
            <option value="sem_url">Sem portal cadastrado</option>
          </select>
        </label>
        <label>
          Situação do login
          <select value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value)}>
            <option value="">Todas</option>
            {SITUACOES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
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
          className="adm-card portais-edicao"
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <h2>Editar acesso</h2>
          <p className="adm-muted">
            {editando.origemAba ? `${editando.origemAba} · linha ${editando.origemLinha}` : 'Cadastro manual'}
          </p>
          <div className="adm-fields">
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
            <label className="adm-check">
              <input
                type="checkbox"
                checked={rascunho.ativo}
                onChange={(e) => setRascunho({ ...rascunho, ativo: e.target.checked })}
              />
              Ativo (entra nas rodadas de login)
            </label>
          </div>
          <div className="portais-acoes">
            <button type="submit" className="adm-primary" disabled={ocupado}>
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
        <div className="adm-card portais-historico">
          <div className="adm-between">
            <h2>Histórico · {historico.acesso.cliente || historico.acesso.usuario}</h2>
            <button type="button" onClick={() => setHistorico(null)}>
              Fechar
            </button>
          </div>
          {historico.itens.length === 0 ? (
            <p className="adm-muted">Sem registros.</p>
          ) : (
            <ul>
              {historico.itens.map((h, i) => (
                <li key={i}>
                  <strong>{h.acao}</strong> · {dataCurta(h.em)} · {h.origem}
                  {h.campos.length > 0 && <> · {h.campos.join(', ')}</>}
                  {h.detalhe && <> · {h.detalhe}</>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {acessos === null ? (
        <p className="adm-muted" role="status">
          Carregando acessos…
        </p>
      ) : acessos.length === 0 ? (
        <p className="adm-empty">Nenhum acesso encontrado com esses filtros.</p>
      ) : (
        <div className="portais-tabela">
          <table>
            <caption className="adm-muted">
              {acessos.length} de {total} acessos exibidos
            </caption>
            <thead>
              <tr>
                <th scope="col">Cliente</th>
                <th scope="col">Portal</th>
                <th scope="col">Usuário / código</th>
                <th scope="col">Senha</th>
                <th scope="col">Login</th>
                <th scope="col">Testado em</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {acessos.map((item) => (
                <tr key={item.id}>
                  <td>
                    {item.cliente || <span className="adm-muted">—</span>}
                    {!item.ativo && <span className="adm-tag">inativo</span>}
                  </td>
                  <td>
                    {item.urlId ?? '—'}
                    <div className="adm-muted portais-url">{item.url}</div>
                  </td>
                  <td>
                    {item.usuario || '—'}
                    {item.codigoEmpresa && <div className="adm-muted">cód. {item.codigoEmpresa}</div>}
                  </td>
                  <td>
                    {verSenha === item.id ? item.senha : '••••••'}
                    <button
                      type="button"
                      className="portais-link"
                      onClick={() => setVerSenha(verSenha === item.id ? null : item.id)}
                    >
                      {verSenha === item.id ? 'ocultar' : 'ver'}
                    </button>
                  </td>
                  <td>
                    <span className={`portais-badge portais-${item.situacaoLogin}`}>
                      {rotuloSituacao(item.situacaoLogin)}
                    </span>
                    {item.detalheLogin && <div className="adm-muted">{item.detalheLogin}</div>}
                    {item.testePedidoEm && <div className="adm-muted">teste pedido {dataCurta(item.testePedidoEm)}</div>}
                  </td>
                  <td>{dataCurta(item.testadoEm)}</td>
                  <td className="portais-acoes-linha">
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
                    <button type="button" disabled={ocupado} onClick={() => void pedirTeste(item)}>
                      Pedir teste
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
