import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Props = {
  /** Itens aguardando o Galt (status enviado). null enquanto carrega. */
  queued: number | null;
  /** Itens com falha na última execução. null enquanto carrega. */
  failures: number | null;
  /** Início/fim da última rodada do D-10. */
  lastRunAt: string | null;
  /** Último evento de login (tentativa/resultado) vindo do banco. */
  lastEventAt: string | null;
  /** Destino do clique (normalmente Hoje). */
  to: string;
};

function decorrido(iso: string, agora: number) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 'sem rodada';
  const s = Math.max(0, Math.round((agora - t) / 1000));
  if (s < 60) return 'há instantes';
  const min = Math.floor(s / 60);
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} d`;
}

/**
 * Indicador vivo do Autopilot na barra superior: só informa o estado derivado
 * dos dados (fila, falhas e última rodada) e leva a Hoje ao clicar.
 * Ponto verde pulsando quando houve evento de login no último minuto; âmbar
 * quando há itens aguardando; cinza quando ocioso. Respeita prefers-reduced-motion.
 */
export function AutopilotStatus({ queued, failures, lastRunAt, lastEventAt, to }: Props) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAgora(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const carregando = queued === null || failures === null;
  const recente = Boolean(lastEventAt) && agora - Date.parse(lastEventAt as string) <= 60000;
  const ponto = recente ? 'ok' : !carregando && queued > 0 ? 'warn' : 'idle';
  const rodada = lastRunAt ? `última rodada ${decorrido(lastRunAt, agora)}` : 'sem rodada';
  const completo = carregando
    ? 'Autopilot: carregando o estado'
    : `Autopilot: na fila ${queued}, ${failures} ${failures === 1 ? 'falha' : 'falhas'}, ${rodada}`;
  const curto = carregando
    ? 'Autopilot'
    : `Autopilot · Na fila ${queued} · Falhas ${failures}`;

  return (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className="h-8 gap-1.5 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
    >
      <Link to={to} aria-label={`${completo}. Abrir Hoje.`}>
        <span
          aria-hidden="true"
          className={cn(
            'h-2 w-2 shrink-0 rounded-full',
            ponto === 'ok' && 'bg-[#478603]',
            ponto === 'ok' && recente && 'animate-pulse motion-reduce:animate-none',
            ponto === 'warn' && 'bg-[#a86a00]',
            ponto === 'idle' && 'bg-[#8a939d]',
          )}
        />
        <span className="font-medium text-foreground">Autopilot</span>
        {!carregando && (
          <>
            <span className="hidden whitespace-nowrap xl:inline">
              · Na fila {queued} · Falhas {failures} · {rodada}
            </span>
            <span className="whitespace-nowrap xl:hidden">{curto.replace('Autopilot · ', '· ')}</span>
          </>
        )}
      </Link>
    </Button>
  );
}
