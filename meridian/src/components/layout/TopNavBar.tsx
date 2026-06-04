import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import type { Breakpoint } from '../../hooks/useBreakpoint.ts';
import type { NavTab } from './BottomNavBar.tsx';
import { cn } from '../../lib/utils.ts';
import { useWorkspace, useWorkspaces } from '../../context/WorkspaceContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { clearAllLocalData } from '../../services/api/local/storage.ts';
import { resetLocalStore } from '../../services/api/local/local-store.ts';
import { resetMockStore } from '../../services/api/mock/mock-store.ts';
import { Button } from '../ui/Button.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { Modal } from '../ui/Modal.tsx';
import { WorkspaceSwitcher } from './WorkspaceSwitcher.tsx';
import { ProfileMenu } from './ProfileMenu.tsx';

const VALID_TABS: ReadonlySet<string> = new Set(['Schedule', 'Team', 'Insights', 'Archive', 'Settings']);

const NAV_ITEMS: { id: NavTab; icon: string }[] = [
  { id: 'Schedule', icon: 'calendar_view_week' },
  { id: 'Team', icon: 'group' },
  { id: 'Insights', icon: 'insights' },
  { id: 'Archive', icon: 'archive' },
];

function activeTabFromPath(pathname: string): NavTab {
  const segments = pathname.split('/').filter(Boolean);
  const raw = segments[2] ?? 'schedule';
  const candidate = raw.charAt(0).toUpperCase() + raw.slice(1);
  return VALID_TABS.has(candidate) ? (candidate as NavTab) : 'Schedule';
}

interface TopNavBarProps {
  breakpoint: Breakpoint;
  displayName: string;
}

export function TopNavBar({ breakpoint, displayName }: TopNavBarProps) {
  const { workspaces, active, switchWorkspace } = useWorkspaces();
  const { mode } = useWorkspace();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { slug } = useParams();
  const location = useLocation();
  const activeTab = activeTabFromPath(location.pathname);
  const isDesktop = breakpoint === 'desktop';
  const isMobile = breakpoint === 'mobile';
  const isLocal = mode === 'local';
  const isPremium = user?.plan !== 'free';
  const showSwitcher = workspaces.length > 1 || isPremium;

  return (
    <header data-component="TopNavBar" className={cn(
      'glass fixed top-0 w-full z-50 flex items-center justify-between',
      isMobile ? 'h-12 px-4' : 'h-16 px-8',
    )}>
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <img src="/favicon.svg" alt="" aria-hidden="true" className={cn(isMobile ? 'h-6 w-6' : 'h-7 w-7')} />
          <span className={cn(
            'font-headline font-extrabold text-primary tracking-tight',
            isMobile ? 'text-xl' : 'text-2xl',
          )}>
            Meridian
          </span>

          {showSwitcher ? (
            <WorkspaceSwitcher
              workspaces={workspaces}
              activeId={active.id}
              onSwitch={switchWorkspace}
              isMobile={isMobile}
              canCreate={isPremium}
            />
          ) : (
            <span className={cn(
              'font-label text-on-surface-variant bg-surface-container rounded-full',
              isMobile ? 'text-xs px-2 py-0.5' : 'text-sm px-3 py-1',
            )}>
              {active.name}
            </span>
          )}
        </div>

        {isDesktop && (
          <nav className="flex items-center gap-1 ml-4">
            {NAV_ITEMS.map((item) => (
              <Button
                key={item.id}
                variant="ghost"
                size="sm"
                onClick={() => navigate(`/workspaces/${slug}/${item.id.toLowerCase()}`)}
                className={cn(
                  '!rounded-none flex items-center gap-1.5 px-4 py-2',
                  activeTab === item.id
                    ? 'text-primary font-bold shadow-[inset_0_-2px_0_0_var(--color-primary)]'
                    : 'text-on-surface-variant hover:bg-surface-container/30',
                )}
              >
                <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                {item.id}
              </Button>
            ))}
          </nav>
        )}
      </div>

      <div className="flex items-center gap-2">
        {(isLocal || mode === 'mock') && !isMobile && (
          <ResetButton mode={mode} />
        )}
        <ProfileMenu displayName={displayName} isMobile={isMobile} />
      </div>
    </header>
  );
}

function ResetButton({ mode }: { mode: string }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { resetWorkspace } = useWorkspaces();

  const isLocal = mode === 'local';
  const title = isLocal ? 'Reset Your Data' : 'Reset Demo';
  const description = isLocal
    ? 'This will permanently delete all your availability, team members, and workspace data. You\'ll start fresh with an empty grid.'
    : 'This will reload the app and restore all demo data to its original state. Any changes you made during this session will be lost.';

  const handleConfirm = () => {
    setConfirmOpen(false);
    clearAllLocalData();
    resetLocalStore();
    resetMockStore();
    resetWorkspace();
  };

  return (
    <>
      <Tooltip content={title} side="bottom">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setConfirmOpen(true)}
          aria-label={title}
          className="text-xs text-on-surface-variant gap-1"
        >
          <span className="material-symbols-outlined text-sm">restart_alt</span>
          Reset
        </Button>
      </Tooltip>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)}>
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-error/10">
              <span className="material-symbols-outlined text-xl text-error">restart_alt</span>
            </span>
            <h2 className="text-lg font-bold text-on-surface">{title}</h2>
          </div>

          <p className="text-sm text-on-surface-variant leading-relaxed">{description}</p>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="rounded-xl bg-error px-4 py-2 text-sm font-semibold text-on-error hover:bg-error/90 transition-colors cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
