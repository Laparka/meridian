export interface Workspace {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  description: string | null;
  mode: 'prod';
  memberCount: number;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface CreateWorkspaceRequest {
  tenantId: string;
  userId: string;
  email: string;
  name: string;
  description?: string;
}

export interface ListWorkspacesRequest {
  tenantId: string;
  userId: string;
}

export interface GetWorkspaceRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
}

export interface DeleteWorkspaceRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
}

export interface IWorkspaceService {
  createWorkspace(request: CreateWorkspaceRequest): Promise<Workspace>;
  listWorkspaces(request: ListWorkspacesRequest, email: string): Promise<Workspace[]>;
  getWorkspace(request: GetWorkspaceRequest): Promise<Workspace>;
  deleteWorkspace(request: DeleteWorkspaceRequest): Promise<void>;
}
