import { useEffect, useState } from 'react';

/**
 * true quando a viewport é estreita (celular, até 767px). Serve para tabelas com
 * colunas combinadas: no desktop o DataTable mostra todas as colunas; no celular,
 * menos colunas com o mesmo conteúdo empilhado, sem rolagem horizontal.
 *
 * @example const compacta = useCompactViewport(); const colunas = compacta ? colunasCelular : colunasDesktop;
 */
export function useCompactViewport(query = '(max-width: 767px)') {
  const [compacta, setCompacta] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const atualizar = () => setCompacta(mq.matches);
    atualizar();
    mq.addEventListener('change', atualizar);
    return () => mq.removeEventListener('change', atualizar);
  }, [query]);

  return compacta;
}
