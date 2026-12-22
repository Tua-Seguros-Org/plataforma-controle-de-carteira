import type { PropsWithChildren } from 'react';
import { Toaster as Sonner } from '@/components/ui/sonner';

/** Provedores globais mínimos: os avisos (sonner) e o restante da árvore. */
export function AppProviders({ children }: PropsWithChildren) {
  return (
    <>
      <Sonner />
      {children}
    </>
  );
}
