import { useWorkspaceContext } from '../context/WorkspaceContext.tsx';
import type { IMemberApi } from '../services/api/member/types.ts';

export function useMemberApi(): IMemberApi {
  return useWorkspaceContext().memberApi;
}
