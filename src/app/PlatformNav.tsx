import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { PLATFORM_SECTIONS, type SectionId } from './platformSections';

type Props = {
  active: SectionId;
  collapsed?: boolean;
  onNavigate?: () => void;
};

/** Menu lateral da plataforma, usado no desktop (colapsável) e na gaveta do celular. */
export function PlatformNav({ active, collapsed = false, onNavigate }: Props) {
  return (
    <nav aria-label="Seções da plataforma" className="px-2.5">
      <ul className="grid gap-1">
        {PLATFORM_SECTIONS.map((section) => {
          const Icon = section.icon;
          const isActive = active === section.id;
          return (
            <li key={section.id}>
              <Link
                to={section.to}
                onClick={onNavigate}
                aria-current={isActive ? 'page' : undefined}
                title={collapsed ? section.label : undefined}
                className={cn(
                  'flex min-h-[40px] items-center gap-3 rounded-md px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#61ce70]',
                  isActive
                    ? 'bg-[#2b3037] text-white shadow-[inset_3px_0_0_#61ce70]'
                    : 'text-[#c6ced5] hover:bg-white/[0.06] hover:text-white',
                  collapsed && 'justify-center px-0',
                )}
              >
                <Icon size={18} aria-hidden="true" className="shrink-0" />
                <span className={cn('truncate', collapsed && 'sr-only')}>{section.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
