import type { Workspace } from '../../../types/workspace.ts';

export interface CreateWorkspaceRequest {
  name: string;
  description?: string;
}

export interface IWorkspaceApi {
  getWorkspaces(): Promise<Workspace[]>;
  getWorkspaceById(id: string): Promise<Workspace | null>;
  createWorkspace(request: CreateWorkspaceRequest): Promise<Workspace>;
  deleteWorkspace(workspaceId: string): Promise<void>;
}
