import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';

/** Aviso de mudança que chega pelo canal `tua:d10` (sem dado sensível: só tabela e operação). */
export type AvisoTua = { tabela: string; op: string };

const CANAL = 'tua:d10';
const EVENTO = 'evento';

/**
 * Realtime do cockpit: assina o canal privado `tua:d10`, que recebe um aviso por
 * broadcast quando o D-10, os acessos ou as tentativas mudam (gatilhos em tua_private).
 * O aviso não carrega dado sensível — quem ouve relê pelo RPC já autorizado.
 * Devolve true quando o canal está assinado; false mantém o polling como reserva.
 *
 * @example const aoVivo = useTuaRealtime(() => void atualizar());
 */
export function useTuaRealtime(aoAviso: (aviso: AvisoTua) => void): boolean {
  const [ativo, setAtivo] = useState(false);
  const handler = useRef(aoAviso);
  handler.current = aoAviso;

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let canal: RealtimeChannel | null = null;
    try {
      canal = getSupabaseClient()
        .channel(CANAL, { config: { private: true, broadcast: { self: false } } })
        .on('broadcast', { event: EVENTO }, (mensagem) => {
          const dados = (mensagem as { payload?: { tabela?: unknown; op?: unknown } } | undefined)?.payload ?? {};
          handler.current({ tabela: String(dados.tabela ?? ''), op: String(dados.op ?? '') });
        })
        .subscribe((status) => setAtivo(status === 'SUBSCRIBED'));
    } catch {
      setAtivo(false);
    }
    return () => {
      setAtivo(false);
      if (canal) {
        try {
          void getSupabaseClient().removeChannel(canal);
        } catch {
          /* canal já encerrado */
        }
      }
    };
  }, []);

  return ativo;
}
