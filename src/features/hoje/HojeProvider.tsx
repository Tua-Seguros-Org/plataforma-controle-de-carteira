import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { d10Rpc } from '@/features/d10/api';
import { useTuaRealtime } from '@/lib/realtime';
import { HojeContext, type D10Hoje, type HojeEstado } from './hoje';

/** Intervalo da leitura de reserva do cockpit quando o canal em tempo real não está assinado. */
const INTERVALO_MS = 15000;
/** Com o canal ao vivo, a leitura periódica só confere o que passou (reserva lenta). */
const INTERVALO_AO_VIVO_MS = 60000;

/** Uma leitura só para a barra (Autopilot) e a seção Hoje: ao vivo pelo canal tua:d10, com reserva de 15 s. */
export function HojeProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<HojeEstado>({ dados: null, erro: '', carregando: true });
  const emVoo = useRef(false);

  const atualizar = useCallback(async () => {
    if (emVoo.current) return;
    emVoo.current = true;
    try {
      const dados = await d10Rpc<D10Hoje>('hoje');
      setEstado({ dados, erro: '', carregando: false });
    } catch (e) {
      setEstado((s) => ({
        dados: s.dados,
        erro: e instanceof Error ? e.message : 'Não foi possível carregar o resumo de Hoje.',
        carregando: false,
      }));
    } finally {
      emVoo.current = false;
    }
  }, []);

  const agendado = useRef<number | null>(null);
  const aoAviso = useCallback(() => {
    if (agendado.current !== null) return;
    agendado.current = window.setTimeout(() => {
      agendado.current = null;
      void atualizar();
    }, 400);
  }, [atualizar]);
  const aoVivo = useTuaRealtime(aoAviso);

  useEffect(
    () => () => {
      if (agendado.current !== null) window.clearTimeout(agendado.current);
    },
    [],
  );

  useEffect(() => {
    void atualizar();
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void atualizar();
    };
    const id = window.setInterval(aoVoltar, aoVivo ? INTERVALO_AO_VIVO_MS : INTERVALO_MS);
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [atualizar, aoVivo]);

  return <HojeContext.Provider value={{ ...estado, atualizar, aoVivo }}>{children}</HojeContext.Provider>;
}
