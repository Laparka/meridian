import type { Workspace } from '../../../../types/workspace.ts';
import type { WorkspaceRecord } from '../../../../types/workspace.ts';
import type { IWorkspaceApi, CreateWorkspaceRequest } from '../types.ts';
import type { LocalStore } from '../../local/local-store.ts';
import { getLocalStore } from '../../local/local-store.ts';
import { ApiError } from '../../http.ts';
import { toSlug } from '../../../../lib/slug.ts';

class LocalWorkspaceApi implements IWorkspaceApi {
  private readonly store: LocalStore;
  private readonly userId: string;

  constructor(userId: string) {
    this.userId = userId;
    this.store = getLocalStore(userId);
  }

  async getWorkspaces(): Promise<Workspace[]> {
    return this.store.resolveWorkspaces(this.store.getDefaultTenantId());
  }

  async getWorkspaceById(id: string): Promise<Workspace | null> {
    return this.store.resolveWorkspace(id);
  }

  async createWorkspace(request: CreateWorkspaceRequest): Promise<Workspace> {
    const now = new Date().toISOString();
    const id = `ws-${crypto.randomUUID().slice(0, 8)}`;
    const record: WorkspaceRecord = {
      id,
      tenantId: this.store.getDefaultTenantId(),
      slug: toSlug(request.name),
      name: request.name,
      description: request.description,
      createdAtUtc: now,
      updatedAtUtc: now,
    };
    this.store.putWorkspace(record);
    this.store.putMembership({
      userId: this.userId,
      workspaceId: id,
      role: 'admin',
      status: 'active',
      joinedAtUtc: now,
    });
    return { ...record, mode: 'local', memberCount: 1 };
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    const ws = this.store.resolveWorkspace(workspaceId);
    if (!ws) throw new ApiError(404, 'Not Found', { message: 'Workspace not found' });
    this.store.deleteWorkspace(workspaceId);
  }
}

export function createLocalWorkspaceApi(userId: string): IWorkspaceApi {
  return new LocalWorkspaceApi(userId);
}
