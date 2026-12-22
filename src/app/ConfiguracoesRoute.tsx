import { AccessSettings, SettingsHome } from '@/features/configuracoes/Settings';
import type { Catalog, Detail } from '@/features/usuarios/model';
import { useQuery } from '@/features/usuarios/operations';
import { QueryView } from '@/features/usuarios/shared';

/** Seção Configurações e a área Acessos (grupo=acessos): cada uma no seu chunk, sob demanda. */
export function ConfiguracoesRoute({ acessos }: { acessos: boolean }) {
  const me = useQuery<Detail>('me');
  const catalog = useQuery<Catalog>('catalog', {}, Boolean(me.data) && acessos, String(me.data?.version));

  if (!acessos) return <SettingsHome directory={me.data?.capabilities.directory} />;
  return (
    <QueryView query={me}>
      {(person) => (
        <QueryView query={catalog}>
          {(records) => (
            <AccessSettings
              person={person}
              catalog={records}
              refreshMe={me.refresh}
              refreshCatalog={catalog.refresh}
            />
          )}
        </QueryView>
      )}
    </QueryView>
  );
}
