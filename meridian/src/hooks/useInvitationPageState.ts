import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NavigateFunction } from 'react-router';
import type { WorkspaceInvitationInfo, InvitationStatus } from '../types/invitation.ts';
import type { ApiMode } from '../types/auth.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { decodeInviteLink, verifyInviteSignature } from '../lib/invite-link.ts';
import { fetchWorkspaceInvitationInfo } from '../services/api/invite/public.ts';
import { acceptInvitationPublic, declineInvitationPublic, InviteAcceptError } from '../services/api/invite/accept.ts';
import { DEMO_GUEST } from '../services/api/invite/demo-guest.ts';

export type PageState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'inactive'; status: InvitationStatus }
  | { phase: 'ready'; info: WorkspaceInvitationInfo }
  | { phase: 'accepting'; info: WorkspaceInvitationInfo }
  | { phase: 'joined'; slug: string }
  | { phase: 'pending_approval'; workspaceName: string }
  | { phase: 'accept_error'; info: WorkspaceInvitationInfo; message: string };

export function useInvitationPageState(code: string, navigate: NavigateFunction) {
  const { status: authStatus, user } = useAuth();
  const [state, setState] = useState<PageState>({ phase: 'loading' });

  const decoded = useMemo(() => decodeInviteLink(code), [code]);
  const linkMode: ApiMode = decoded?.mode ?? 'prod';
  const isPreviewOnly = linkMode === 'local';

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!decoded) {
        setState({ phase: 'error', message: 'This invitation link is invalid or has been removed.' });
        return;
      }

      try {
        const info = await fetchWorkspaceInvitationInfo(code, linkMode);
        if (cancelled) return;

        if (!info) {
          setState({ phase: 'error', message: 'This invitation link is invalid or has been removed.' });
          return;
        }

        if (info.status !== 'active') {
          setState({ phase: 'inactive', status: info.status });
          return;
        }

        if (info.email && linkMode !== 'prod' && user?.email) {
          const match = await verifyInviteSignature(code, user.email);
          if (!match) {
            setState({ phase: 'error', message: 'This invitation link is invalid or has been removed.' });
            return;
          }
        }

        setState({ phase: 'ready', info });
      } catch {
        if (!cancelled) {
          setState({ phase: 'error', message: 'Something went wrong while loading the invitation.' });
        }
      }
    }

    load();
    return () => { cancelled = true; };
  }, [code, linkMode, decoded, authStatus, user?.email]);

  const getAcceptUser = useCallback(() => {
    if (linkMode === 'mock') return DEMO_GUEST;
    if (!user) throw new Error('User must be authenticated to accept invitations');
    return {
      userId: user.id,
      displayName: user.displayName,
      email: user.email,
    };
  }, [linkMode, user]);

  const handleAccept = useCallback(async () => {
    if (isPreviewOnly) return;
    if (state.phase !== 'ready' && state.phase !== 'accept_error') return;
    const { info } = state;

    setState({ phase: 'accepting', info });

    try {
      const result = await acceptInvitationPublic(code, linkMode, getAcceptUser());
      if (result.status === 'pending_approval') {
        setState({ phase: 'pending_approval', workspaceName: info.workspaceName });
      } else {
        setState({ phase: 'joined', slug: result.slug });
      }
    } catch (e) {
      const message = e instanceof InviteAcceptError
        ? e.message
        : 'Something went wrong while accepting the invitation.';
      setState({ phase: 'accept_error', info, message });
    }
  }, [isPreviewOnly, code, linkMode, state, getAcceptUser]);

  const goHome = useCallback(() => {
    navigate('/', { replace: true });
  }, [navigate]);

  const handleDecline = useCallback(async () => {
    if (isPreviewOnly) return;
    await declineInvitationPublic(code, linkMode);
    goHome();
  }, [isPreviewOnly, code, linkMode, goHome]);

  const isAuthenticated = authStatus === 'ready';

  return {
    state,
    linkMode,
    isPreviewOnly,
    isAuthenticated,
    user,
    handleAccept,
    handleDecline,
    goHome,
  } as const;
}
