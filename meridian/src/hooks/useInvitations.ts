import { useCallback, useEffect, useState } from 'react';
import type { Invitation } from '../types/invitation.ts';
import type { CreateMemberInvitationRequest, CreatePublicInvitationRequest } from '../services/api/invite/types.ts';
import { useInviteApi } from './useInviteApi.ts';
import { useOptimisticList } from './useOptimisticList.ts';
import { useToast } from './useToast.ts';

interface UseInvitationsReturn {
  invitations: Invitation[];
  loading: boolean;
  creating: boolean;
  createMember: (params: CreateMemberInvitationRequest) => Promise<void>;
  createPublic: (params: CreatePublicInvitationRequest) => Promise<void>;
  revoke: (id: string) => Promise<void>;
  refresh: () => void;
}

export function useInvitations(): UseInvitationsReturn {
  const inviteApi = useInviteApi();
  const { success: toastSuccess, error: toastError } = useToast();

  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const { withOptimistic } = useOptimisticList(invitations, setInvitations);

  const refresh = useCallback(() => {
    setLoading(true);
    inviteApi
      .getInvitations()
      .then(setInvitations)
      .catch(() => toastError('Failed to load invitations'))
      .finally(() => setLoading(false));
  }, [inviteApi, toastError]);

  useEffect(() => { refresh(); }, [refresh]);

  const createMember = useCallback(
    async (params: CreateMemberInvitationRequest) => {
      setCreating(true);
      try {
        const inv = await inviteApi.createMemberInvitation(params);
        setInvitations((prev) => [inv, ...prev]);
        toastSuccess('Invitation created');
      } catch {
        toastError('Failed to create invitation');
      } finally {
        setCreating(false);
      }
    },
    [inviteApi, toastSuccess, toastError],
  );

  const createPublic = useCallback(
    async (params: CreatePublicInvitationRequest) => {
      setCreating(true);
      try {
        const inv = await inviteApi.createPublicInvitation(params);
        setInvitations((prev) => [inv, ...prev]);
        toastSuccess('Public invitation created');
      } catch {
        toastError('Failed to create invitation');
      } finally {
        setCreating(false);
      }
    },
    [inviteApi, toastSuccess, toastError],
  );

  const revoke = useCallback(
    async (id: string) => {
      await withOptimistic(
        (prev) => prev.map((inv) => (inv.id === id ? { ...inv, status: 'revoked' as const } : inv)),
        () => inviteApi.revokeInvitation(id),
        (err) => toastError(err.message || 'Failed to revoke invitation'),
      );
    },
    [inviteApi, toastError, withOptimistic],
  );

  return { invitations, loading, creating, createMember, createPublic, revoke, refresh };
}
