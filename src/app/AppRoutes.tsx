import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthBoundary, LoginPage } from '@/features/auth';
import NotFound from '@/pages/NotFound';

/* A tela de login é a primeira pintura e fica no chunk inicial; o resto entra sob demanda. */
const PlatformRoute = lazy(() => import('./PlatformRoute').then((m) => ({ default: m.PlatformRoute })));
const FirstAccessPage = lazy(() =>
  import('@/features/auth/FirstAccessPage').then((m) => ({ default: m.FirstAccessPage })),
);

function Carregando({ texto }: { texto: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6 py-10">
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {texto}
      </p>
    </main>
  );
}

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AuthBoundary />}>
          <Route index element={<LoginPage />} />
          <Route
            path="/primeiro-acesso"
            element={
              <Suspense fallback={<Carregando texto="Carregando…" />}>
                <FirstAccessPage />
              </Suspense>
            }
          />
          <Route
            path="/plataforma"
            element={
              <Suspense fallback={<Carregando texto="Abrindo a plataforma…" />}>
                <PlatformRoute />
              </Suspense>
            }
          />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
