import type { Workspace } from '../../../../types/workspace.ts';
import type { IWorkspaceApi, CreateWorkspaceRequest } from '../types.ts';
import type { HttpClient } from '../../http.ts';
import { ApiError } from '../../http.ts';

class RestWorkspaceApi implements IWorkspaceApi {
  private readonly http: HttpClient;

  constructor(http: HttpClient) {
    this.http = http;
  }

  getWorkspaces(): Promise<Workspace[]> {
    return this.http.get<Workspace[]>('/api/workspaces');
  }

  async getWorkspaceById(id: string): Promise<Workspace | null> {
    try {
      return await this.http.get<Workspace>(`/api/workspaces/${id}`);
    } catch (e: unknown) {
      if (e instanceof ApiError && e.isNotFound) return null;
      throw e;
    }
  }

  createWorkspace(request: CreateWorkspaceRequest): Promise<Workspace> {
    return this.http.post<Workspace>('/api/workspaces', request);
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    await this.http.delete(`/api/workspaces/${workspaceId}`);
  }
}

export function createRestWorkspaceApi(http: HttpClient): IWorkspaceApi {
  return new RestWorkspaceApi(http);
}
