import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  d10Rpc,
  iniciarD10,
  type D10Contrato,
  type D10Execucao,
  type D10Log,
  type D10Resumo,
} from './api';
import { SITUACOES } from '@/features/portais/api';
import { PageHeader } from '@/components/tua/PageHeader';
import { Button } from '@/components/ui/button';
import './d10.css';

function hora(valor: string | null) {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', { hour12: false });
}

function dataHora(valor: string | null) {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function duracao(inicio: string, fim: string | null) {
  const a = new Date(inicio).getTime();
  const b = fim ? new Date(fim).getTime() : Date.now();
  if (Number.isNaN(a) || Number.isNaN(b)) return '';
  const s = Math.max(0, Math.round((b - a) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}min ${s % 60}s`;
}

function dataCurta(iso: string) {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function rotuloLogin(id: string | null | undefined) {
  if (!id) return 'Sem credencial';
  return SITUACOES.find((x) => x.id === id)?.label ?? id;
}

const STATUS_LABEL: Record<string, string> = {
  pendente: 'Na fila',
  rodando: 'Rodando',
  concluida: 'Concluída',
  erro: 'Erro',
};

export function D10Page() {
  const [resumo, setResumo] = useState<D10Resumo | null>(null);
  const [contratos, setContratos] = useState<D10Contrato[]>([]);
  const [execucoes, setExecucoes] = useState<D10Execucao[]>([]);
  const [atual, setAtual] = useState<{ execucao: D10Execucao; logs: D10Log[] } | null>(null);
  const [acompanhando, setAcompanhando] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [filtroLogin, setFiltroLogin] = useState('');
  const [agora, setAgora] = useState(Date.now());
  const inicioRef = useRef<number>(0);

  const carregarDados = useCallback(async () => {
    try {
      const [r, lista, hist] = await Promise.all([
        d10Rpc<D10Resumo | null>('resumo'),
        d10Rpc<D10Contrato[]>('listar'),
        d10Rpc<D10Execucao[]>('execucoes'),
      ]);
      setResumo(r);
      setContratos(lista);
      setExecucoes(hist);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o D-10.');
    }
  }, []);

  useEffect(() => {
    void carregarDados();
  }, [carregarDados]);

  useEffect(() => {
    if (!acompanhando) return;
    let parar = false;
    const consultar = async () => {
      try {
        const r = await d10Rpc<{ execucao: D10Execucao; logs: D10Log[] }>('execucao', { id: acompanhando });
        if (parar) return;
        setAtual(r);
        if (r.execucao.status === 'concluida' || r.execucao.status === 'erro') {
          setAcompanhando(null);
          setOcupado(false);
          await carregarDados();
        }
      } catch {
        // tenta de novo no próximo ciclo
      }
    };
    void consultar();
    const id = window.setInterval(() => void consultar(), 2000);
    return () => {
      parar = true;
      window.clearInterval(id);
    };
  }, [acompanhando, carregarDados]);

  useEffect(() => {
    if (!acompanhando) return;
    const id = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [acompanhando]);

  async function rodar() {
    setErro('');
    setOcupado(true);
    try {
      const r = await iniciarD10();
      inicioRef.current = Date.now();
      setAgora(Date.now());
      setAtual({
        execucao: {
          id: r.execucaoId,
          data_ref: '',
          status: 'pendente',
          origem: 'app',
          iniciado_em: new Date().toISOString(),
          concluido_em: null,
          erro: null,
          dias: 10,
          janela_de: null,
          janela_ate: null,
          contratos_ativos: null,
          candidatos: null,
          total: null,
        },
        logs: [],
      });
      setAcompanhando(r.execucaoId);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível iniciar o D-10.');
      setOcupado(false);
    }
  }

  async function verExecucao(id: number) {
    try {
      const r = await d10Rpc<{ execucao: D10Execucao; logs: D10Log[] }>('execucao', { id });
      setAtual(r);
      if (r.execucao.status === 'pendente' || r.execucao.status === 'rodando') setAcompanhando(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir a execução.');
    }
  }

  const kpiLogin = useMemo(() => {
    let logado = 0, sem = 0, desatualizada = 0, outro = 0;
    for (const c of contratos) {
      if (!c.loginSituacao) sem++;
      else if (c.loginSituacao === 'logado') logado++;
      else if (c.loginSituacao === 'recusado') desatualizada++;
      else outro++;
    }
    return { logado, sem, desatualizada, outro };
  }, [contratos]);

  const passaLogin = useCallback((c: D10Contrato) => {
    if (!filtroLogin) return true;
    if (filtroLogin === 'sem') return !c.loginSituacao;
    if (filtroLogin === 'pendente') return !!c.loginSituacao && c.loginSituacao !== 'logado';
    return c.loginSituacao === filtroLogin;
  }, [filtroLogin]);

  const lista = useMemo(() => {
    const termo = busca.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!termo) return contratos.filter(passaLogin);
    return contratos.filter(passaLogin).filter((c) =>
      [c.cliente, c.operadora, c.produto, c.policyNumber]
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .includes(termo),
    );
  }, [contratos, busca, passaLogin]);

  const emAndamento = acompanhando !== null;
  const logs = atual?.logs ?? [];
  const statusAtual = atual?.execucao.status ?? '';

  return (
    <section className="d10" aria-labelledby="d10-titulo">
      <PageHeader
        titleId="d10-titulo"
        kicker="Operação D-10 · vencimentos"
        title="Vencimentos D-10"
        description={
          <>
            Entram os contratos ativos cuja próxima fatura vence em até <strong>10 dias</strong> (de hoje até
            hoje+10, no fuso de São Paulo). O pré-filtro usa o dia de vencimento do contrato (
            <code>due_day</code>) e a confirmação vem da apólice (<code>pending_invoices[].due_date</code>).
            Fonte: API do Moltrio.
          </>
        }
        actions={
          <Button type="button" onClick={() => void rodar()} disabled={ocupado || emAndamento}>
            {emAndamento ? 'Rodando…' : 'Rodar D-10 agora'}
          </Button>
        }
      />

      {erro && (
        <div className="adm-error" role="alert">
          <p>{erro}</p>
        </div>
      )}

      {resumo && (
        <div className="d10-kpis">
          <article className="d10-kpi">
            <span>Contratos no D-10</span>
            <strong>{resumo.total}</strong>
            <small>
              janela {dataCurta(resumo.janela_de)}–{dataCurta(resumo.janela_ate)} · ref. {resumo.data_ref}
            </small>
          </article>
          <article className="d10-kpi">
            <span>Candidatos (pré-filtro)</span>
            <strong>{resumo.candidatos}</strong>
            <small>contratos com due_day na janela</small>
          </article>
          <article className="d10-kpi">
            <span>Contratos ativos (Moltrio)</span>
            <strong>{resumo.contratos_ativos}</strong>
            <small>base consultada</small>
          </article>
        </div>
      )}

      {(atual || execucoes.length > 0) && (
        <section className="d10-painel" aria-label="Execução e logs">
          <div className="d10-painel-head">
            <h2>Execução {atual ? `#${atual.execucao.id}` : ''}</h2>
            {atual && (
              <span className={`d10-status d10-status-${statusAtual}`}>
                {STATUS_LABEL[statusAtual] ?? statusAtual}
                {statusAtual === 'rodando' && ` · ${duracao(atual.execucao.iniciado_em, new Date(agora).toISOString())}`}
                {statusAtual === 'concluida' && ` em ${duracao(atual.execucao.iniciado_em, atual.execucao.concluido_em)}`}
              </span>
            )}
          </div>
          {atual && (
            <p className="d10-meta">
              Origem: {atual.execucao.origem} · iniciada {hora(atual.execucao.iniciado_em)}
              {atual.execucao.concluido_em ? ` · concluída ${hora(atual.execucao.concluido_em)}` : ''}
              {atual.execucao.erro ? ` · ${atual.execucao.erro}` : ''}
            </p>
          )}
          <ol className="d10-logs" aria-live="polite">
            {logs.length === 0 && <li className="d10-log-vazio">Aguardando os primeiros logs…</li>}
            {logs.map((l) => (
              <li key={l.id} className={l.nivel === 'erro' ? 'is-erro' : undefined}>
                <time>{hora(l.em)}</time>
                <span>{l.mensagem}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="d10-bloco">
        <div className="d10-bloco-head">
          <h2>Contratos no D-10 de hoje</h2>
          <input
            type="search"
            placeholder="Filtrar por cliente, operadora, produto"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        {contratos.length > 0 && (
          <div className="d10-login-resumo">
            <span className="d10-login-chip d10-lg-ok">Login confirmado: {kpiLogin.logado}</span>
            <span className="d10-login-chip d10-lg-bad">Credencial desatualizada: {kpiLogin.desatualizada}</span>
            <span className="d10-login-chip d10-lg-warn">Outras pendências: {kpiLogin.outro}</span>
            <span className="d10-login-chip d10-lg-none">Sem credencial: {kpiLogin.sem}</span>
            <select value={filtroLogin} onChange={(e) => setFiltroLogin(e.target.value)} aria-label="Filtrar por login">
              <option value="">Todos</option>
              <option value="logado">Login confirmado</option>
              <option value="pendente">Não confirmados</option>
              <option value="recusado">Credencial desatualizada</option>
              <option value="sem">Sem credencial</option>
            </select>
          </div>
        )}
        {contratos.length === 0 ? (
          <p className="d10-vazio">Nenhum snapshot do D-10 ainda. Rode o D-10 agora para gerar o lote de hoje.</p>
        ) : (
          <div className="d10-tabela">
            <table>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Operadora</th>
                  <th>Produto</th>
                  <th>Apólice</th>
                  <th>Vence</th>
                  <th>Dias</th>
                  <th>Login no portal</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => (
                  <tr key={`${c.contratoId}-${c.dueDate}`}>
                    <td>{c.cliente}</td>
                    <td>{c.operadora}</td>
                    <td>{c.produto}</td>
                    <td>{c.policyNumber}</td>
                    <td>{dataCurta(c.dueDate)}</td>
                    <td>{c.diasRestantes === 0 ? 'hoje' : `${c.diasRestantes}d`}</td>
                    <td className={`d10-login d10-lg-${c.loginSituacao ?? 'sem'}`}>
                      {rotuloLogin(c.loginSituacao)}
                      {c.loginPortal && <small>{c.loginPortal}{c.loginUsuario ? ` · ${c.loginUsuario}` : ''}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {execucoes.length > 0 && (
        <section className="d10-bloco">
          <h2>Últimas execuções</h2>
          <div className="d10-tabela">
            <table>
              <thead>
                <tr>
                  <th>Início</th>
                  <th>Status</th>
                  <th>Origem</th>
                  <th>Tempo</th>
                  <th>Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {execucoes.map((e) => (
                  <tr key={e.id}>
                    <td>{dataHora(e.iniciado_em)}</td>
                    <td>
                      <span className={`d10-status d10-status-${e.status}`}>{STATUS_LABEL[e.status] ?? e.status}</span>
                    </td>
                    <td>{e.origem}</td>
                    <td>{duracao(e.iniciado_em, e.concluido_em)}</td>
                    <td>{e.total ?? '—'}</td>
                    <td>
                      <button type="button" className="d10-link" onClick={() => void verExecucao(e.id)}>
                        logs
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
