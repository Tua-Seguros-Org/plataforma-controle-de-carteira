import { lazy, Suspense, useEffect, useState } from 'react';
import { ChevronDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { signOut, useAuth } from '@/features/auth';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { AutopilotStatus, Kbd, PageSkeleton } from '@/components/tua';
import type { EntryRole } from '@/features/acessos/PlatformEntry';
import { accessUrl, isAccessTab } from '@/features/configuracoes/navigation';
import { cn } from '@/lib/utils';
import { HojeProvider } from '@/features/hoje/HojeProvider';
import { useHoje } from '@/features/hoje/hoje';
import { PlatformErrorBoundary } from './PlatformErrorBoundary';
import { CommandPalette } from './CommandPalette';
import { PlatformNav } from './PlatformNav';
import { sectionLabel, type SectionId } from './platformSections';
import './shell.css';

/* Code-split por seção: o shell abre leve e cada seção entra quando é visitada. */
const HojePage = lazy(() => import('@/features/hoje/HojePage').then((m) => ({ default: m.HojePage })));
const PortaisPage = lazy(() => import('@/features/portais/PortaisPage').then((m) => ({ default: m.PortaisPage })));
const D10Page = lazy(() => import('@/features/d10/D10Page').then((m) => ({ default: m.D10Page })));
const LogsPage = lazy(() => import('@/features/eventos/LogsPage').then((m) => ({ default: m.LogsPage })));
const PessoasPage = lazy(() =>
  import('@/features/pessoas/PessoasPage').then((m) => ({ default: m.PessoasPage })),
);
const SecaoCarteiras = lazy(() =>
  import('./CarteirasRoute').then((m) => ({ default: m.CarteirasRoute })),
);
const SecaoConfiguracoes = lazy(() =>
  import('./ConfiguracoesRoute').then((m) => ({ default: m.ConfiguracoesRoute })),
);

const SIDEBAR_KEY = 'tua.plataforma.sidebar-recolhida';

/** Rótulo do atalho da paleta: ⌘K no Mac, Ctrl K nos outros sistemas. */
function atalhoDaPaleta() {
  if (typeof navigator === 'undefined') return 'Ctrl K';
  const sistema = `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`;
  return /mac|iphone|ipad/i.test(sistema) ? '⌘K' : 'Ctrl K';
}

function lerRecolhida() {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
}

/** Indicador vivo do Autopilot na barra superior: só lê o resumo de Hoje. */
function AutopilotBar() {
  const { dados } = useHoje();
  const ex = dados?.execucao ?? null;
  return (
    <AutopilotStatus
      queued={dados ? (ex ? ex.porStatus.enviado : 0) : null}
      failures={dados ? (ex ? ex.porStatus.falha : 0) : null}
      lastRunAt={ex ? ex.concluidoEm ?? ex.iniciadoEm : null}
      lastEventAt={dados?.ultimoEventoEm ?? null}
      to="/plataforma?secao=hoje"
    />
  );
}

export function PlatformPage({ role }: { role: EntryRole }) {
  return (
    <HojeProvider>
      <PlatformShell role={role} />
    </HojeProvider>
  );
}

function PlatformShell({ role }: { role: EntryRole }) {
  const { user } = useAuth();
  const [logoutError, setLogoutError] = useState('');
  const [collapsed, setCollapsed] = useState(lerRecolhida);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletaAberta, setPaletaAberta] = useState(false);
  const [atalho] = useState(atalhoDaPaleta);
  const [params] = useSearchParams();
  const section = params.get('secao');
  const settings = section === 'configuracoes';
  const accesses = settings && params.get('grupo') === 'acessos';
  const portais = section === 'portais';
  const d10 = section === 'd10';
  const logs = section === 'logs';
  const pessoas = section === 'pessoas';
  const activeSection: SectionId = portais
    ? 'portais'
    : d10
      ? 'd10'
      : logs
        ? 'logs'
        : pessoas
          ? 'pessoas'
          : settings
            ? 'configuracoes'
            : section === 'carteiras'
              ? 'carteiras'
              : 'hoje';
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
    } catch {
      /* estado de exibição: se o navegador bloquear o localStorage, segue sem persistir */
    }
  }, [collapsed]);

  useEffect(() => {
    document.title = `${sectionLabel(activeSection)} · Plataforma Tua`;
  }, [activeSection]);

  /* ⌘K / Ctrl+K abre e fecha a paleta de comandos em qualquer seção. */
  useEffect(() => {
    function aoTeclar(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      setPaletaAberta((aberta) => !aberta);
    }
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, []);

  if (isAccessTab(section)) {
    return <Navigate replace to={accessUrl(section, section === 'convites' && params.has('adicionar'))} />;
  }

  async function leave() {
    setLogoutError('');
    try { await signOut(); }
    catch { setLogoutError('Não foi possível encerrar a sessão. Tente novamente.'); }
  }

  const cargo = role === 'owner' ? 'Admin master' : role === 'admin' ? 'Admin' : 'Membro';
  const email = user?.email ?? '';
  const inicial = email.charAt(0).toUpperCase() || '?';
  const secaoAtual = sectionLabel(activeSection);

  return <div className="tua-shell flex min-h-dvh bg-background text-foreground">
    <a
      href="#tua-conteudo"
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow-md"
    >
      Pular para o conteúdo
    </a>

    <aside
      aria-label="Plataforma Tua"
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-white/10 bg-[#14171a] text-white md:flex',
        collapsed ? 'w-[68px]' : 'w-[240px]',
      )}
    >
      <div
        className={cn(
          'flex items-center gap-2 border-b border-white/10 px-3 py-3',
          collapsed ? 'flex-col justify-center px-2' : 'justify-between',
        )}
      >
        <Link
          to="?secao=hoje"
          className="flex min-w-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#61ce70]"
          aria-label="Tua Seguros — ir para Hoje"
        >
          <img src="/tua-logo.png" alt="Tua Seguros" className={cn('w-auto', collapsed ? 'h-4' : 'h-[26px]')} />
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((valor) => !valor)}
          aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#b9c2ca] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#61ce70]"
        >
          {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
        </button>
      </div>
      <div className="flex-1 overflow-y-auto py-3">
        <PlatformNav active={activeSection} collapsed={collapsed} />
      </div>
      {!collapsed && (
        <p className="border-t border-white/10 px-4 py-3 text-[11px] text-[#8b959e]">Plataforma Tua · uso interno</p>
      )}
    </aside>

    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <SheetContent side="left" className="w-[264px] max-w-[82vw] border-r-0 bg-[#14171a] p-0 text-white">
        <SheetTitle className="sr-only">Navegação da plataforma</SheetTitle>
        <SheetDescription className="sr-only">Escolha uma seção da Plataforma Tua.</SheetDescription>
        <div className="flex h-full flex-col">
          <div className="flex items-center border-b border-white/10 px-4 py-3">
            <img src="/tua-logo.png" alt="Tua Seguros" className="h-[26px] w-auto" />
          </div>
          <div className="flex-1 overflow-y-auto py-3">
            <PlatformNav active={activeSection} onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      </SheetContent>
    </Sheet>

    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 flex h-[52px] shrink-0 items-center gap-2 border-b border-border bg-card px-3 sm:px-5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 md:hidden"
          onClick={() => setDrawerOpen(true)}
          aria-label="Abrir menu de navegação"
        >
          <Menu size={18} aria-hidden="true" />
        </Button>
        <nav aria-label="Trilha de navegação" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-[13px]">
            <li className="hidden text-muted-foreground sm:block">Tua Seguros</li>
            <li aria-hidden="true" className="hidden text-muted-foreground/60 sm:block">/</li>
            <li className="truncate font-medium text-foreground" aria-current="page">{secaoAtual}</li>
          </ol>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPaletaAberta(true)}
            aria-label={`Buscar ou agir (${atalho})`}
            aria-keyshortcuts="Meta+K Control+K"
            className="h-8 gap-2 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
          >
            <Search size={15} aria-hidden="true" />
            <span className="hidden lg:inline">Buscar ou agir…</span>
            <Kbd className="hidden sm:inline-flex">{atalho}</Kbd>
          </Button>
          <AutopilotBar />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 gap-2 px-1.5 text-xs font-normal text-muted-foreground hover:text-foreground"
              >
                <span className="sr-only">Menu do usuário</span>
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-foreground"
                >
                  {inicial}
                </span>
                <span className="hidden max-w-[190px] truncate sm:inline">{email}</span>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <div className="grid gap-0.5 px-2 py-1.5">
                <p className="truncate text-sm font-medium text-foreground">{email}</p>
                <p className="text-xs text-muted-foreground">{cargo}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="gap-2 text-[#8f2a24] focus:text-[#8f2a24]"
                onSelect={() => void leave()}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sair da plataforma
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <CommandPalette open={paletaAberta} onOpenChange={setPaletaAberta} />

      <main id="tua-conteudo" className="min-w-0" aria-label="Área principal">
        <div className="tua-page">
          {logoutError && (
            <div role="alert" className="mb-4 rounded-md border border-[#f1c9c4] bg-[#fdf3f2] px-3 py-2 text-sm text-[#7c241f]">
              {logoutError}
            </div>
          )}
          <PlatformErrorBoundary resetKey={activeSection}>
            {/* key={activeSection}: ao trocar de seção o bloco anterior desmonta na hora (sem ficar oculto à espera do chunk). */}
            <Suspense key={activeSection} fallback={<PageSkeleton label="Carregando seção…" />}>
              {activeSection === 'hoje' ? (
                <HojePage />
              ) : portais ? (
                <PortaisPage />
              ) : d10 ? (
                <D10Page />
              ) : logs ? (
                <LogsPage />
              ) : pessoas ? (
                <PessoasPage />
              ) : settings ? (
                <SecaoConfiguracoes acessos={accesses} />
              ) : (
                <SecaoCarteiras />
              )}
            </Suspense>
          </PlatformErrorBoundary>
        </div>
      </main>
    </div>
  </div>;
}
