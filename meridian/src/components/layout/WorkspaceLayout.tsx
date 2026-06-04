import { useCallback } from 'react';
import { Outlet, useLoaderData, useLocation, useNavigate, useNavigation } from 'react-router';
import { useAuth } from '../../context/AuthContext.tsx';
import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.ts';
import { useCurrentUser } from '../../context/WorkspaceContext.tsx';
import { WorkspaceProvider } from '../../context/WorkspaceContext.tsx';
import { ParticipantProvider } from '../../context/ParticipantContext.tsx';
import { BestSlotsProvider } from '../../context/BestSlotsContext.tsx';
import { TeamTimeFinderProvider } from '../../context/TeamTimeFinderContext.tsx';
import { TopNavBar } from './TopNavBar.tsx';
import { BottomNavBar } from './BottomNavBar.tsx';
import { LOCAL_KEYS } from '../../lib/storage-keys.ts';
import { APP_NAME } from '../../lib/app-meta.ts';
import type { Workspace } from '../../types/workspace.ts';

export interface WorkspaceLoaderData {
  workspace: Workspace;
  workspaces: Workspace[];
}

function extractTab(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  return segments[2] ?? 'schedule';
}

function WorkspaceChrome() {
  const bp = useBreakpoint();
  const currentUser = useCurrentUser();
  const location = useLocation();
  const navigation = useNavigation();

  const tab = extractTab(location.pathname);
  const label = tab.charAt(0).toUpperCase() + tab.slice(1);
  useDocumentTitle(`${label} — ${APP_NAME}`);

  const isDesktop = bp === 'desktop';
  const isMobile = bp === 'mobile';
  const hasBottomNav = !isDesktop;

  const topBarH = isMobile ? 'var(--top-bar-h-mobile)' : 'var(--top-bar-h)';
  const bottomBarH = hasBottomNav ? 'var(--bottom-bar-h)' : '0px';
  const isNavigating = navigation.state === 'loading';

  return (
    <div data-component="WorkspaceChrome" className="h-screen overflow-hidden bg-surface text-on-surface">
      {isNavigating && (
        <div className="fixed inset-x-0 top-0 z-[60] h-0.5 bg-primary/20">
          <div className="h-full w-1/3 animate-[progress_1s_ease-in-out_infinite] bg-primary rounded-r" />
        </div>
      )}

      <TopNavBar breakpoint={bp} displayName={currentUser.displayName} />

      <div
        className="flex"
        style={{ height: `calc(100vh - ${bottomBarH})`, paddingTop: topBarH }}
      >
        <Outlet />
      </div>

      {hasBottomNav && <BottomNavBar />}
    </div>
  );
}

export function WorkspaceLayout() {
  const data = useLoaderData() as WorkspaceLoaderData | null;
  const { mode, userId } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleSwitchWorkspace = useCallback(
    (id: string) => {
      const tab = extractTab(location.pathname);
      const ws = data?.workspaces.find((w) => w.id === id);
      const targetSlug = ws?.slug ?? id;
      if (userId) {
        try {
          localStorage.setItem(LOCAL_KEYS.lastWorkspace(userId), targetSlug);
        } catch {
          /* ignore */
        }
      }
      navigate(`/workspaces/${targetSlug}/${tab}`, { replace: true });
    },
    [data?.workspaces, userId, location.pathname, navigate],
  );

  const handleWorkspaceLost = useCallback(() => {
    navigate('/', { replace: true });
  }, [navigate]);

  if (!data) return null;

  const { workspace, workspaces } = data;

  return (
    <WorkspaceProvider
      mode={mode}
      userId={userId}
      workspaceId={workspace.id}
      workspaces={workspaces}
      onSwitchWorkspace={handleSwitchWorkspace}
      onWorkspaceLost={handleWorkspaceLost}
    >
      <ParticipantProvider>
        <BestSlotsProvider>
          <TeamTimeFinderProvider>
            <WorkspaceChrome />
          </TeamTimeFinderProvider>
        </BestSlotsProvider>
      </ParticipantProvider>
    </WorkspaceProvider>
  );
}
