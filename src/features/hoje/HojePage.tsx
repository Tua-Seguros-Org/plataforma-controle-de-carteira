import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { iniciarD10 } from '@/features/d10/api';
import { portaisCall } from '@/features/portais/api';
import {
  AttentionList,
  EmptyState,
  ErrorState,
  PageHeader,
  PageSkeleton,
  avisarErro,
  avisarFeito,
  type AttentionItem,
} from '@/components/tua';
import { Button } from '@/components/ui/button';
import { useHoje } from './hoje';

function horaCurta(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function diaHora(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const hoje = new Date();
  const mesmoDia = d.toDateString() === hoje.toDateString();
  return mesmoDia
    ? `hoje às ${horaCurta(iso)}`
    : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
}

function duracaoTxt(segundos: number | null) {
  if (segundos === null || segundos === undefined) return '';
  const s = Math.max(0, Math.round(segundos));
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}min ${s % 60}s`;
}

function decorridoCurto(iso: string | null) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'há instantes';
  const min = Math.floor(s / 60);
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} d`;
}

export function HojePage() {
  const { dados, erro, carregando, atualizar, aoVivo } = useHoje();
  const navigate = useNavigate();
  const [rodando, setRodando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function rodar() {
    setRodando(true);
    try {
      await iniciarD10();
      avisarFeito('D-10 iniciado.', 'Os logs aparecem em D-10.');
      await atualizar();
      navigate('/plataforma?secao=d10');
    } catch (e) {
      avisarErro('Não foi possível rodar o D-10.', e);
    } finally {
      setRodando(false);
    }
  }

  async function enviarGalt() {
    setEnviando(true);
    try {
      const r = await portaisCall<{ enviados: number }>('acessos.enviar_galt', {});
      avisarFeito(
        `${r.enviados} ${r.enviados === 1 ? 'pendência enviada' : 'pendências enviadas'} para o Galt.`,
        'O resultado volta no status de cada acesso e nos Logs.',
      );
      await atualizar();
    } catch (e) {
      avisarErro('Não foi possível enviar as pendências.', e);
    } finally {
      setEnviando(false);
    }
  }

  const ex = dados?.execucao ?? null;
  const ac = dados?.acessos ?? null;
  const itens: AttentionItem[] = [];

  if (ex) {
    const s = ex.porStatus;
    if (s.falha > 0) {
      itens.push({
        key: 'falha',
        count: s.falha,
        tone: 'bad',
        title: 'Login com falha no D-10',
        reason: 'Contratos cuja credencial o portal recusou, bloqueou ou não confirmou na última execução.',
        action: {
          label: 'Ver falhas no D-10',
          to: '/plataforma?secao=d10&visao=kanban&status=falha',
        },
      });
    }
    if (s.enviado > 0) {
      itens.push({
        key: 'enviado',
        count: s.enviado,
        tone: 'warn',
        title: 'Aguardando o Galt',
        reason: 'Credenciais enviadas para login automático e ainda sem resultado.',
        action: {
          label: 'Ver aguardando',
          to: '/plataforma?secao=d10&visao=kanban&status=enviado',
        },
      });
    }
    if (s.semCredencial > 0) {
      itens.push({
        key: 'sem-credencial',
        count: s.semCredencial,
        tone: 'neutral',
        title: 'Contratos sem credencial',
        reason: 'Contratos do D-10 sem acesso vinculado aos portais.',
        action: {
          label: 'Ver no D-10',
          to: '/plataforma?secao=d10&visao=kanban&status=sem_credencial',
        },
      });
    }
  }

  if (ac && ac.pendentes > 0) {
    const partes: string[] = [];
    if (ac.recusados > 0) partes.push(`${ac.recusados} ${ac.recusados === 1 ? 'recusada' : 'recusadas'}`);
    if (ac.impedidos > 0) partes.push(`${ac.impedidos} ${ac.impedidos === 1 ? 'impedida' : 'impedidas'}`);
    if (ac.dadosPendentes > 0) partes.push(`${ac.dadosPendentes} com dados faltando`);
    const detalhe = partes.length > 0 ? ` (${partes.join(' · ')})` : '';
    itens.push({
      key: 'acessos',
      count: ac.pendentes,
      tone: 'warn',
      title: 'Credenciais com pendência nos portais',
      reason: `Acessos que precisam de correção ou novo teste${detalhe}.`,
      action: {
        label: 'Abrir Acessos aos portais',
        to: '/plataforma?secao=portais&situacao=pendencia',
      },
    });
  }

  if (ex) {
    const s = ex.porStatus;
    const duracao = duracaoTxt(ex.duracaoSegundos);
    const situacao =
      ex.status === 'concluida'
        ? `Concluída ${diaHora(ex.concluidoEm)}${duracao ? ` em ${duracao}` : ''}`
        : ex.status === 'erro'
          ? `Terminou com erro ${diaHora(ex.concluidoEm)}`
          : ex.status === 'rodando' || ex.status === 'pendente'
            ? `Em execução desde ${diaHora(ex.iniciadoEm)}`
            : `Iniciada ${diaHora(ex.iniciadoEm)}`;
    const tentativa = dados?.ultimaTentativaEm
      ? ` · última tentativa de login ${decorridoCurto(dados.ultimaTentativaEm)}`
      : '';
    itens.push({
      key: 'ultima-execucao',
      count: ex.total ?? ex.itens,
      tone: 'info',
      title: 'Última execução do D-10',
      reason: `${situacao} · ${s.logado} de ${ex.itens} logins confirmados${tentativa}.`,
      action: { label: 'Abrir D-10', to: '/plataforma?secao=d10' },
    });
  }

  const podeEnviar = Boolean(ac && ac.pendentes + ac.naoTestados > 0);

  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="hoje-titulo">
      <PageHeader
        titleId="hoje-titulo"
        kicker="Cockpit operacional"
        title="Hoje"
        description={
          aoVivo
            ? 'O que precisa de você agora, derivado da última execução do D-10 e dos acessos aos portais. Atualiza ao vivo quando o Autopilot grava um resultado.'
            : 'O que precisa de você agora, derivado da última execução do D-10 e dos acessos aos portais. Atualiza sozinho a cada 15 s.'
        }
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => void enviarGalt()}
              disabled={enviando || !podeEnviar}
            >
              {enviando ? 'Enviando…' : 'Enviar pendências ao Galt'}
            </Button>
            <Button type="button" onClick={() => void rodar()} disabled={rodando}>
              {rodando ? 'Iniciando…' : 'Rodar D-10'}
            </Button>
          </>
        }
      />

      {carregando && !dados && <PageSkeleton label="Carregando o cockpit de Hoje…" />}

      {!carregando && !dados && erro && <ErrorState error={erro} onRetry={() => void atualizar()} />}

      {dados && (
        <>
          {erro && (
            <p role="status" className="text-xs text-muted-foreground">
              Não foi possível atualizar agora ({erro}). Mostrando a última leitura.
            </p>
          )}
          {itens.length > 0 ? (
            <AttentionList items={itens} label="Fila de atenção de Hoje" />
          ) : (
            <EmptyState
              title="Nada pedindo atenção agora"
              description="Sem falhas de login, itens aguardando o Galt ou credenciais com pendência na última leitura."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link to="/plataforma?secao=d10">Abrir D-10</Link>
                </Button>
              }
            />
          )}
          {itens.length === 0 && !ex && (
            <p className="text-sm text-muted-foreground">
              Nenhuma execução do D-10 registrada ainda. Use “Rodar D-10” para gerar o primeiro lote.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Última leitura às {horaCurta(dados.geradoEm)}.{aoVivo ? ' Atualização ao vivo ativa.' : ''}
          </p>
        </>
      )}
    </section>
  );
}
