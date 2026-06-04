import type { ApiMode } from './auth.ts';

/**
 * Workspace as returned by IWorkspaceApi.
 *
 * `mode` and `memberCount` are derived at the API layer — they are NOT
 * stored in the mock/local store or in DynamoDB. The store holds the
 * core fields (id, tenantId, slug, name, description, timestamps).
 */
export interface Workspace {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  description?: string;
  mode: ApiMode;
  memberCount: number;
  createdAtUtc: string;
  updatedAtUtc: string;
}

/**
 * Core workspace fields as stored in the database — no derived fields.
 */
export type WorkspaceRecord = Omit<Workspace, 'mode' | 'memberCount'>;
