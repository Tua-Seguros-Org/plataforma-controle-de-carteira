import { useState } from 'react';
import { BriefcaseBusiness, CalendarClock, KeyRound, LogOut, Palette, ScrollText, Settings2, UserPlus } from 'lucide-react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { signOut, useAuth } from '@/features/auth';
import { Button } from '@/components/ui/button';
import type { EntryRole } from '@/features/acessos/PlatformEntry';
import { AccessSettings, SettingsHome } from '@/features/configuracoes/Settings';
import { PortaisPage } from '@/features/portais/PortaisPage';
import { D10Page } from '@/features/d10/D10Page';
import { LogsPage } from '@/features/eventos/LogsPage';
import { PessoasPage } from '@/features/pessoas/PessoasPage';
import { EstiloPage } from '@/features/estilo/EstiloPage';
import { accessUrl, isAccessTab } from '@/features/configuracoes/navigation';
import type { Catalog, Detail } from '@/features/usuarios/model';
import { useQuery } from '@/features/usuarios/operations';
import { Portfolios } from '@/features/usuarios/Portfolios';
import { QueryView } from '@/features/usuarios/shared';
import '@/features/usuarios/admin.css';
import '@/features/configuracoes/settings.css';
import '@/features/configuracoes/corporate.css';

export function PlatformPage({ role }: { role: EntryRole }) {
  const { user } = useAuth();
  const [logoutError, setLogoutError] = useState('');
  const [params] = useSearchParams();
  const section = params.get('secao');
  const settings = section === 'configuracoes';
  const accesses = settings && params.get('grupo') === 'acessos';
  const portais = section === 'portais';
  const d10 = section === 'd10';
  const logs = section === 'logs';
  const pessoas = section === 'pessoas';
  const estilo = section === 'estilo';
  const me = useQuery<Detail>('me');
  const catalog = useQuery<Catalog>('catalog', {}, Boolean(me.data) && ((settings && accesses) || (!settings && !portais && !d10 && !logs && !pessoas && !estilo)), String(me.data?.version));

  if (isAccessTab(section)) {
    return <Navigate replace to={accessUrl(section, section === 'convites' && params.has('adicionar'))} />;
  }

  async function leave() {
    setLogoutError('');
    try { await signOut(); }
    catch { setLogoutError('Não foi possível encerrar a sessão. Tente novamente.'); }
  }

  return <div className="tua-platform">
    <aside className="tua-platform-sidebar" aria-label="Plataforma Tua">
      <div className="tua-platform-brand"><div className="access-brand">Tua Seguros</div></div>
      <nav className="adm-navigation" aria-label="Seções da plataforma">
        <Link to="?secao=carteiras" aria-current={!settings && !portais && !d10 && !logs && !pessoas && !estilo ? 'page' : undefined}><BriefcaseBusiness size={18} aria-hidden="true"/>Carteiras</Link>
        <Link to="?secao=d10" aria-current={d10 ? 'page' : undefined}><CalendarClock size={18} aria-hidden="true"/>D-10</Link>
        <Link to="?secao=portais" aria-current={portais ? 'page' : undefined}><KeyRound size={18} aria-hidden="true"/>Acessos aos portais</Link>
        <Link to="?secao=logs" aria-current={logs ? 'page' : undefined}><ScrollText size={18} aria-hidden="true"/>Logs</Link>
        <Link to="?secao=pessoas" aria-current={pessoas ? 'page' : undefined}><UserPlus size={18} aria-hidden="true"/>Pessoas</Link>
        <Link to="?secao=estilo" aria-current={estilo ? 'page' : undefined}><Palette size={18} aria-hidden="true"/>Estilo</Link>
        <Link to="?secao=configuracoes" aria-current={settings ? 'page' : undefined}><Settings2 size={18} aria-hidden="true"/>Configurações</Link>
      </nav>
      <div className="tua-platform-account">
        <div className="account-identity">
          <span>{user.email}</span>
          <small>{(me.data?.role ?? role) === 'owner' ? 'Admin master' : (me.data?.role ?? role) === 'admin' ? 'Admin' : 'Membro'}</small>
        </div>
        <Button className="tua-platform-exit" variant="ghost" onClick={() => void leave()}><LogOut size={16} aria-hidden="true"/> Sair da plataforma</Button>
        {logoutError && <p role="alert">{logoutError}</p>}
      </div>
    </aside>
    <main className="tua-platform-main adm-main" aria-label="Área principal">
      {portais ? <PortaisPage/> : d10 ? <D10Page/> : logs ? <LogsPage/> : pessoas ? <PessoasPage/> : estilo ? <EstiloPage/> : settings && !accesses ? <SettingsHome directory={me.data?.capabilities.directory}/> :
        <QueryView query={me}>{person => <QueryView query={catalog}>{records => accesses
          ? <AccessSettings person={person} catalog={records} refreshMe={me.refresh} refreshCatalog={catalog.refresh} />
          : <Portfolios me={person} catalog={records} refreshCatalog={catalog.refresh}/>
        }</QueryView>}</QueryView>
      }
    </main>
  </div>;
}
