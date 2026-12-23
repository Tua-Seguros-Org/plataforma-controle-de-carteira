import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { d10Rpc } from '@/features/d10/api';
import { HojeContext, type D10Hoje, type HojeEstado } from './hoje';

/** Intervalo da leitura viva do cockpit (Hoje e indicador Autopilot). */
const INTERVALO_MS = 15000;

/** Uma leitura só para a barra (Autopilot) e a seção Hoje, atualizada a cada 15 s. */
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

  useEffect(() => {
    void atualizar();
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void atualizar();
    };
    const id = window.setInterval(aoVoltar, INTERVALO_MS);
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [atualizar]);

  return <HojeContext.Provider value={{ ...estado, atualizar }}>{children}</HojeContext.Provider>;
}
