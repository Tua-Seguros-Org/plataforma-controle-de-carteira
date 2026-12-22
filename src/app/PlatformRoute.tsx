import { PlatformEntry } from '@/features/acessos/PlatformEntry';
import { PlatformPage } from './PlatformPage';

/**
 * Rota /plataforma: verifica o vínculo de acesso e abre o shell executivo.
 * Fica num chunk próprio (React.lazy em AppRoutes), carregado só depois do login.
 */
export function PlatformRoute() {
  return <PlatformEntry>{(role) => <PlatformPage role={role} />}</PlatformEntry>;
}
