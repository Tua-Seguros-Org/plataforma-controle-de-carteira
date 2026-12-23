import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';

/** Aviso de mudança que chega pelo canal `tua:d10` (sem dado sensível: só tabela e operação). */
export type AvisoTua = { tabela: string; op: string };

const CANAL = 'tua:d10';
const EVENTO = 'evento';

type OuvinteAviso = (aviso: AvisoTua) => void;
type OuvinteStatus = (aoVivo: boolean) => void;

/* Um único canal por aba: o Realtime não aceita o mesmo tópico assinado duas vezes na mesma conexão.
   Quem precisa do aviso (Hoje, D-10) entra como ouvinte; o canal abre no primeiro e fecha no último. */
const ouvintes = new Set<OuvinteAviso>();
const ouvintesStatus = new Set<OuvinteStatus>();
let canal: RealtimeChannel | null = null;
let aoVivo = false;
let referencias = 0;

function avisarStatus(valor: boolean) {
  if (aoVivo === valor) return;
  aoVivo = valor;
  for (const ouvinte of ouvintesStatus) ouvinte(aoVivo);
}

function abrirCanal() {
  if (typeof window === 'undefined' || !isSupabaseConfigured()) return;
  try {
    canal = getSupabaseClient()
      .channel(CANAL, { config: { private: true, broadcast: { self: false } } })
      .on('broadcast', { event: EVENTO }, (mensagem) => {
        const dados = (mensagem as { payload?: { tabela?: unknown; op?: unknown } } | undefined)?.payload ?? {};
        const aviso: AvisoTua = { tabela: String(dados.tabela ?? ''), op: String(dados.op ?? '') };
        for (const ouvinte of ouvintes) ouvinte(aviso);
      })
      .subscribe((status) => avisarStatus(status === 'SUBSCRIBED'));
  } catch {
    canal = null;
    avisarStatus(false);
  }
}

function fecharCanal() {
  avisarStatus(false);
  const atual = canal;
  canal = null;
  if (!atual) return;
  try {
    void getSupabaseClient().removeChannel(atual);
  } catch {
    /* canal já encerrado */
  }
}

/**
 * Realtime do cockpit: assina o canal privado `tua:d10`, que recebe um aviso por
 * broadcast quando o D-10, os acessos ou as tentativas mudam (gatilhos em tua_private).
 * O aviso não carrega dado sensível — quem ouve relê pelo RPC já autorizado.
 * Devolve true quando o canal está assinado; false mantém o polling como reserva.
 *
 * @example const aoVivo = useTuaRealtime(() => void atualizar());
 */
export function useTuaRealtime(aoAviso: OuvinteAviso): boolean {
  const [ativa, setAtiva] = useState(aoVivo);
  const handler = useRef(aoAviso);
  handler.current = aoAviso;

  useEffect(() => {
    const ouvinte: OuvinteAviso = (aviso) => handler.current(aviso);
    ouvintes.add(ouvinte);
    ouvintesStatus.add(setAtiva);
    referencias += 1;
    if (!canal) abrirCanal();
    setAtiva(aoVivo);
    return () => {
      ouvintes.delete(ouvinte);
      ouvintesStatus.delete(setAtiva);
      referencias -= 1;
      if (referencias === 0) fecharCanal();
    };
  }, []);

  return ativa;
}
