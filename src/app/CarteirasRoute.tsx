import type { Catalog, Detail } from '@/features/usuarios/model';
import { useQuery } from '@/features/usuarios/operations';
import { Portfolios } from '@/features/usuarios/Portfolios';
import { QueryView } from '@/features/usuarios/shared';

/** Seção Carteiras: carrega o próprio chunk ao entrar e consulta o catálogo de escopos. */
export function CarteirasRoute() {
  const me = useQuery<Detail>('me');
  const catalog = useQuery<Catalog>('catalog', {}, Boolean(me.data), String(me.data?.version));
  return (
    <QueryView query={me}>
      {(person) => (
        <QueryView query={catalog}>
          {(records) => (
            <Portfolios me={person} catalog={records} refreshCatalog={catalog.refresh} />
          )}
        </QueryView>
      )}
    </QueryView>
  );
}
