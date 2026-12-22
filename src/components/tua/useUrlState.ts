import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { TableSort } from './DataTable';

/**
 * Lê e grava um parâmetro da query string (ex.: q, situacao, ord) para o link
 * reproduzir a visão filtrada. Usa `replace`, então o histórico não enche a cada
 * tecla; os demais parâmetros (secao, grupo, aba) ficam intactos.
 */
export function useUrlParam(nome: string): [string, (valor: string) => void] {
  const [params, setParams] = useSearchParams();
  const valor = params.get(nome) ?? '';
  const gravar = useCallback(
    (novo: string) => {
      setParams(
        (anterior) => {
          const proximo = new URLSearchParams(anterior);
          if (novo) proximo.set(nome, novo);
          else proximo.delete(nome);
          return proximo;
        },
        { replace: true },
      );
    },
    [nome, setParams],
  );
  return [valor, gravar];
}

/**
 * Vários parâmetros do mesmo bloco (ex.: q, portal, situacao) com um único
 * gravador: o clique em "Limpar filtros" muda tudo numa navegação só.
 */
export function useUrlParams<K extends string>(
  nomes: readonly K[],
): [Record<K, string>, (mudancas: Partial<Record<K, string>>) => void] {
  const [params, setParams] = useSearchParams();
  const valores = {} as Record<K, string>;
  for (const nome of nomes) valores[nome] = params.get(nome) ?? '';
  const atualizar = useCallback(
    (mudancas: Partial<Record<K, string>>) => {
      setParams(
        (anterior) => {
          const proximo = new URLSearchParams(anterior);
          for (const [chave, valor] of Object.entries(mudancas)) {
            if (valor) proximo.set(chave, String(valor));
            else proximo.delete(chave);
          }
          return proximo;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  return [valores, atualizar];
}

/** Texto compacto da ordenação na URL: `coluna` (crescente) ou `coluna:desc`. */
export function sortParaTexto(sort: TableSort): string {
  if (!sort) return '';
  return `${sort.id}${sort.desc ? ':desc' : ''}`;
}

/** Ordenação da tabela lida da URL (`ord=coluna:desc`) e gravada no mesmo formato. */
export function useUrlSort(
  nome = 'ord',
  permitidas?: readonly string[],
): [TableSort, (valor: TableSort) => void] {
  const [bruto, gravar] = useUrlParam(nome);
  const id = bruto.split(':')[0] ?? '';
  const desc = bruto.endsWith(':desc');
  const valida = Boolean(id) && (!permitidas || permitidas.includes(id));
  const sort = useMemo<TableSort | null>(() => (valida ? { id, desc } : null), [valida, id, desc]);
  const gravarSort = useCallback(
    (valor: TableSort) => {
      gravar(sortParaTexto(valor));
    },
    [gravar],
  );
  return [sort, gravarSort];
}
