import type { IInviteApi } from '../services/api/invite/types.ts';
import { useWorkspaceContext } from '../context/WorkspaceContext.tsx';

export function useInviteApi(): IInviteApi {
  return useWorkspaceContext().inviteApi;
}
