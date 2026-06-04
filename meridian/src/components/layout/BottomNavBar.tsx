import { useLocation, useNavigate, useParams } from 'react-router';
import { cn } from '../../lib/utils.ts';

export type NavTab = 'Team' | 'Schedule' | 'Insights' | 'Archive' | 'Settings';

const VALID_TABS: ReadonlySet<string> = new Set(['Schedule', 'Team', 'Insights', 'Archive', 'Settings']);

const TABS: { id: NavTab; icon: string }[] = [
  { id: 'Schedule', icon: 'calendar_view_week' },
  { id: 'Team', icon: 'group' },
  { id: 'Insights', icon: 'insights' },
  { id: 'Archive', icon: 'archive' },
  { id: 'Settings', icon: 'settings' },
];

function activeTabFromPath(pathname: string): NavTab {
  const segments = pathname.split('/').filter(Boolean);
  const raw = segments[2] ?? 'schedule';
  const candidate = raw.charAt(0).toUpperCase() + raw.slice(1);
  return VALID_TABS.has(candidate) ? (candidate as NavTab) : 'Schedule';
}

export function BottomNavBar() {
  const navigate = useNavigate();
  const { slug } = useParams();
  const location = useLocation();
  const activeTab = activeTabFromPath(location.pathname);

  return (
    <nav data-component="BottomNavBar" className="fixed left-0 right-0 z-50 glass border-t border-outline-variant/20" style={{ bottom: 0 }}>
      <div className="flex h-16 items-stretch">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(`/workspaces/${slug}/${tab.id.toLowerCase()}`)}
              className={cn(
                'flex flex-1 flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors',
                isActive
                  ? 'text-primary'
                  : 'text-on-surface-variant hover:text-on-surface',
              )}
            >
              <span
                className={cn(
                  'material-symbols-outlined text-xl transition-transform',
                  isActive && 'scale-110',
                )}
              >
                {tab.icon}
              </span>
              <span className={cn(
                'text-[10px] font-label font-semibold tracking-wide',
                isActive && 'font-bold',
              )}>
                {tab.id}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
