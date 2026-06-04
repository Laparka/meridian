import type { Workspace } from '../../../../types/workspace.ts';
import type { WorkspaceRecord } from '../../../../types/workspace.ts';
import type { IWorkspaceApi, CreateWorkspaceRequest } from '../types.ts';
import {
  resolveWorkspaces, resolveWorkspace, putWorkspace, putMembership,
  DEFAULT_TENANT_ID, CURRENT_USER_ID,
} from '../../mock/mock-store.ts';
import { ApiError } from '../../http.ts';
import { toSlug } from '../../../../lib/slug.ts';

class MockWorkspaceApi implements IWorkspaceApi {
  async getWorkspaces(): Promise<Workspace[]> {
    return resolveWorkspaces(DEFAULT_TENANT_ID, 'mock');
  }

  async getWorkspaceById(id: string): Promise<Workspace | null> {
    return resolveWorkspace(id, 'mock');
  }

  async createWorkspace(request: CreateWorkspaceRequest): Promise<Workspace> {
    const now = new Date().toISOString();
    const id = `ws-${crypto.randomUUID().slice(0, 8)}`;
    const record: WorkspaceRecord = {
      id,
      tenantId: DEFAULT_TENANT_ID,
      slug: toSlug(request.name),
      name: request.name,
      description: request.description,
      createdAtUtc: now,
      updatedAtUtc: now,
    };
    putWorkspace(record);
    putMembership({
      userId: CURRENT_USER_ID,
      workspaceId: id,
      role: 'admin',
      status: 'active',
      joinedAtUtc: now,
    });
    return { ...record, mode: 'mock', memberCount: 1 };
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    const ws = resolveWorkspace(workspaceId, 'mock');
    if (!ws) throw new ApiError(404, 'Not Found', { message: 'Workspace not found' });
  }
}

export function createMockWorkspaceApi(): IWorkspaceApi {
  return new MockWorkspaceApi();
}
