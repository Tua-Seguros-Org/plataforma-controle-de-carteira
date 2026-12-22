import { lazy, Suspense, useState } from 'react';
import { ArrowRight, ChevronRight, ShieldCheck } from 'lucide-react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader, PageSkeleton } from '@/components/tua';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SupabaseStatus } from '@/components/SupabaseStatus';
import { delegableCatalog, type Catalog, type Detail } from '@/features/usuarios/model';
import { accessUrl, isAccessTab, type AccessTab } from './navigation';

/* Cada aba de Acessos entra no seu próprio chunk, só quando é aberta. */
const Audit = lazy(() => import('@/features/usuarios/Audit').then((m) => ({ default: m.Audit })));
const Invitations = lazy(() =>
  import('@/features/usuarios/Invitations').then((m) => ({ default: m.Invitations })),
);
const MyAccess = lazy(() => import('@/features/usuarios/MyAccess').then((m) => ({ default: m.MyAccess })));
const People = lazy(() => import('@/features/usuarios/People').then((m) => ({ default: m.People })));
const Profiles = lazy(() => import('@/features/usuarios/Profiles').then((m) => ({ default: m.Profiles })));

export function SettingsHome({ directory }: { directory?: boolean }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="grid min-w-0 gap-5">
      <PageHeader title="Configurações" titleId="configuracoes-titulo" />
      <Link
        className="flex max-w-[45rem] items-center gap-4 rounded-lg border border-border bg-card p-4 shadow-[0_1px_2px_rgba(21,24,28,0.04)] transition-colors hover:border-foreground/25 hover:bg-muted/40"
        to={accessUrl()}
        aria-label="Acessos"
      >
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#eaf5e2] text-[#2f5b19]"
        >
          <ShieldCheck className="h-5 w-5" />
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-base font-semibold text-foreground">Acessos</span>
          <span className="text-sm leading-snug text-muted-foreground">
            {directory
              ? 'Consulte a equipe e as permissões de acesso à plataforma.'
              : 'Consulte seu vínculo e suas permissões na plataforma.'}
          </span>
        </span>
        <ArrowRight size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" />
      </Link>
      <details
        className="max-w-[45rem] rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
        onToggle={(e) => setAberto(e.currentTarget.open)}
      >
        <summary className="cursor-pointer font-medium text-foreground">Status da conexão</summary>
        {aberto && (
          <div className="mt-3">
            <SupabaseStatus />
          </div>
        )}
      </details>
    </div>
  );
}

type Props = { person: Detail; catalog: Catalog; refreshMe: () => void; refreshCatalog: () => void };

export function AccessSettings({ person, catalog, refreshMe, refreshCatalog }: Props) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { capabilities } = person;
  const tabs: { id: AccessTab; label: string; visible: boolean }[] = [
    { id: 'usuarios', label: 'Usuários', visible: capabilities.directory },
    { id: 'convites', label: 'Convites', visible: capabilities.invite },
    { id: 'perfis', label: 'Perfis', visible: capabilities.owner },
    { id: 'historico', label: 'Histórico', visible: capabilities.audit },
    { id: 'meu-acesso', label: 'Meu acesso', visible: true },
  ];
  const available = tabs.filter((tab) => tab.visible);
  const requested = params.get('aba');
  const active = available.find((tab) => tab.id === requested) ?? available[0];
  if (requested && requested !== active.id) return <Navigate replace to={accessUrl(active.id)} />;

  const openInvite = (adding: boolean) => navigate(accessUrl('convites', adding));
  function panel(tab: AccessTab) {
    switch (tab) {
      case 'usuarios':
        return (
          <People me={person} catalog={catalog} refreshMe={refreshMe} onInvite={() => openInvite(true)} />
        );
      case 'convites':
        return (
          <Invitations
            catalog={delegableCatalog(catalog, person)}
            recipients={capabilities.owner ? undefined : person.mandate?.emails ?? []}
            adding={params.has('adicionar')}
            setAdding={openInvite}
          />
        );
      case 'perfis':
        return <Profiles catalog={catalog} refresh={refreshCatalog} />;
      case 'historico':
        return <Audit />;
      case 'meu-acesso':
        return <MyAccess me={person} catalog={catalog} refresh={refreshMe} />;
    }
  }

  return (
    <div className="grid min-w-0 gap-4">
      <PageHeader
        titleId="acessos-titulo"
        title="Acessos"
        breadcrumb={
          <>
            <Link to="?secao=configuracoes" className="hover:text-foreground hover:underline">
              Configurações
            </Link>
            <ChevronRight size={14} aria-hidden="true" className="mx-1 inline align-middle" />
            <span aria-current="page" className="text-foreground">
              Acessos
            </span>
          </>
        }
        description="Usuários, convites, perfis de permissão, histórico e o seu próprio acesso."
      />
      <Tabs
        className="grid min-w-0 gap-0"
        value={active.id}
        onValueChange={(id) => {
          if (isAccessTab(id)) navigate(accessUrl(id));
        }}
      >
        <TabsList
          className="flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-none border-b border-border bg-transparent p-0"
          aria-label="Acessos"
        >
          {available.map((tab) => (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              className="h-10 flex-none rounded-none border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {available.map((tab) => (
          <TabsContent key={tab.id} value={tab.id} className="mt-4 min-w-0">
            {tab.id === active.id && (
              <Suspense key={tab.id} fallback={<PageSkeleton label="Carregando aba…" />}>
                {panel(tab.id)}
              </Suspense>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
