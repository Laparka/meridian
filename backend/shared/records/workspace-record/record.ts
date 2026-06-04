import type { IRecord } from '../base';
import { WorkspaceRecordId } from './record-id';

export class WorkspaceRecord implements IRecord<WorkspaceRecordId> {
  tenantId: string;
  workspaceId: string;
  slug: string;
  name: string;
  description: string | null;
  status: 'active' | 'deleted';
  memberCount: number;
  createdAtUtc: string;
  updatedAtUtc: string;

  constructor(params: {
    tenantId: string;
    workspaceId: string;
    slug: string;
    name: string;
    description: string | null;
    status: 'active' | 'deleted';
    memberCount?: number;
    createdAtUtc: string;
    updatedAtUtc: string;
  }) {
    this.tenantId = params.tenantId;
    this.workspaceId = params.workspaceId;
    this.slug = params.slug;
    this.name = params.name;
    this.description = params.description;
    this.status = params.status;
    this.memberCount = params.memberCount ?? 0;
    this.createdAtUtc = params.createdAtUtc;
    this.updatedAtUtc = params.updatedAtUtc;
  }

  getRecordId(): WorkspaceRecordId {
    return new WorkspaceRecordId(this.tenantId, this.workspaceId);
  }
}
