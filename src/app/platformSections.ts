import {
  BriefcaseBusiness,
  CalendarClock,
  House,
  KeyRound,
  ScrollText,
  Settings2,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';

export type SectionId = 'hoje' | 'carteiras' | 'd10' | 'portais' | 'logs' | 'pessoas' | 'configuracoes';

export type PlatformSection = {
  id: SectionId;
  label: string;
  to: string;
  icon: LucideIcon;
};

/** Seções da plataforma: rótulo, destino e ícone, na ordem do menu lateral. */
export const PLATFORM_SECTIONS: PlatformSection[] = [
  { id: 'hoje', label: 'Hoje', to: '?secao=hoje', icon: House },
  { id: 'carteiras', label: 'Carteiras', to: '?secao=carteiras', icon: BriefcaseBusiness },
  { id: 'd10', label: 'D-10', to: '?secao=d10', icon: CalendarClock },
  { id: 'portais', label: 'Acessos aos portais', to: '?secao=portais', icon: KeyRound },
  { id: 'logs', label: 'Logs', to: '?secao=logs', icon: ScrollText },
  { id: 'pessoas', label: 'Pessoas', to: '?secao=pessoas', icon: UserPlus },
  { id: 'configuracoes', label: 'Configurações', to: '?secao=configuracoes', icon: Settings2 },
];

export function sectionLabel(id: SectionId) {
  return PLATFORM_SECTIONS.find((s) => s.id === id)?.label ?? 'Hoje';
}
