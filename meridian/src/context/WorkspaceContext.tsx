import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Workspace } from '../types/workspace.ts';
import type { TeamMember } from '../types/member.ts';
import type { ApiMode } from '../types/auth.ts';
import type { ICalendarApi } from '../services/api/calendar/types.ts';
import type { IMemberApi } from '../services/api/member/types.ts';
import type { IInviteApi } from '../services/api/invite/types.ts';
import { resolveWorkspaceApi, clearWorkspaceApiCache } from '../services/api/workspace/index.ts';
import { resolveCalendarApi, clearCalendarApiCache } from '../services/api/calendar/index.ts';
import { resolveMemberApi, clearMemberApiCache } from '../services/api/member/index.ts';
import { resolveInviteApi, clearInviteApiCache } from '../services/api/invite/index.ts';
import { useAuth } from './AuthContext.tsx';
interface WorkspaceContextValue {
  workspace: Workspace;
  workspaces: Workspace[];
  switchWorkspace: (id: string) => void;
  resetWorkspace: () => void;
  currentUser: TeamMember;
  updateCurrentUser: (patch: Partial<TeamMember>) => void;
  calendarApi: ICalendarApi;
  memberApi: IMemberApi;
  inviteApi: IInviteApi;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function LoadingSkeleton() {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-surface">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <span className="font-label text-sm text-on-surface-variant">Loading workspace…</span>
      </div>
    </div>
  );
}

function ErrorFallback({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-surface">
      <div className="flex flex-col items-center gap-4 rounded-2xl bg-error-container p-8 text-center">
        <span className="material-symbols-outlined text-4xl text-on-error-container">error</span>
        <p className="font-label text-sm text-on-error-container">{message}</p>
        <button
          onClick={onRetry}
          className="rounded-full bg-error px-6 py-2 text-sm font-bold text-on-error transition-opacity hover:opacity-90"
        >
          Retry
        </button>
      </div>
    </div>
  );
}

interface WorkspaceProviderProps {
  children: ReactNode;
  mode?: ApiMode;
  userId?: string | null;
  workspaceId: string;
  workspaces: Workspace[];
  onSwitchWorkspace: (id: string) => void;
  onWorkspaceLost?: () => void;
}

export function WorkspaceProvider({
  children, mode, userId,
  workspaceId, workspaces, onSwitchWorkspace, onWorkspaceLost,
}: WorkspaceProviderProps) {
  const { user } = useAuth();
  const [value, setValue] = useState<WorkspaceContextValue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const resetWorkspace = useCallback(() => {
    clearCalendarApiCache();
    clearMemberApiCache();
    clearInviteApiCache();
    clearWorkspaceApiCache();
    setValue(null);
    setRetryKey((k) => k + 1);
  }, []);

  const updateCurrentUser = useCallback((patch: Partial<TeamMember>) => {
    setValue((prev) => {
      if (!prev) return prev;
      return { ...prev, currentUser: { ...prev.currentUser, ...patch } };
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setValue(null);
    setError(null);

    async function init() {
      try {
        const uid = userId ?? undefined;
        const knownWs = workspaces.find(w => w.id === workspaceId);
        const effectiveMode = knownWs?.mode ?? mode;
        const wsApi = await resolveWorkspaceApi(effectiveMode, uid);
        const workspace = await wsApi.getWorkspaceById(workspaceId);
        if (!workspace) {
          const isOffline = effectiveMode === 'local' || effectiveMode === 'mock';
          if (isOffline && onWorkspaceLost) {
            onWorkspaceLost();
            return;
          }
          throw new Error(`Workspace "${workspaceId}" not found`);
        }

        const wsMode = workspace.mode;
        const [calendarApi, memberApi, inviteApi] = await Promise.all([
          resolveCalendarApi(workspace.id, wsMode, uid),
          resolveMemberApi(workspace.id, wsMode, uid),
          resolveInviteApi({
            workspaceId: workspace.id,
            tenantId: workspace.tenantId,
            workspaceSlug: workspace.slug,
            workspaceName: workspace.name,
            workspaceDescription: workspace.description,
            inviterName: user!.displayName,
          }, wsMode, uid),
        ]);
        const currentUser = await memberApi.getCurrentUser();

        if (!cancelled) {
          setValue({
            workspace, workspaces,
            switchWorkspace: onSwitchWorkspace,
            resetWorkspace,
            currentUser, updateCurrentUser,
            calendarApi, memberApi, inviteApi,
          });
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load workspace');
        }
      }
    }

    init();
    return () => { cancelled = true; };
  }, [retryKey, mode, userId, user, workspaceId, workspaces, onSwitchWorkspace, onWorkspaceLost, resetWorkspace, updateCurrentUser]);

  if (error) {
    return <ErrorFallback message={error} onRetry={() => setRetryKey((k) => k + 1)} />;
  }

  if (!value) return <LoadingSkeleton />;

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): Workspace {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx.workspace;
}

export function useWorkspaces(): { workspaces: Workspace[]; active: Workspace; switchWorkspace: (id: string) => void; resetWorkspace: () => void } {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspaces must be used within WorkspaceProvider');
  return { workspaces: ctx.workspaces, active: ctx.workspace, switchWorkspace: ctx.switchWorkspace, resetWorkspace: ctx.resetWorkspace };
}

export function useCurrentUser(): TeamMember {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useCurrentUser must be used within WorkspaceProvider');
  return ctx.currentUser;
}

export function useWorkspaceContext(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspaceContext must be used within WorkspaceProvider');
  return ctx;
}
