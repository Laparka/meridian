import type { IRecord } from '../base';
import type { UserPlan } from '../../plan';
import { TenantRecordId } from './record-id';

export class TenantRecord implements IRecord<TenantRecordId> {
  tenantId: string;
  name: string;
  plan: UserPlan;
  status: 'active' | 'deleted';
  createdAtUtc: string;
  updatedAtUtc: string;

  constructor(params: {
    tenantId: string;
    name: string;
    plan: UserPlan;
    status: 'active' | 'deleted';
    createdAtUtc: string;
    updatedAtUtc: string;
  }) {
    this.tenantId = params.tenantId;
    this.name = params.name;
    this.plan = params.plan;
    this.status = params.status;
    this.createdAtUtc = params.createdAtUtc;
    this.updatedAtUtc = params.updatedAtUtc;
  }

  getRecordId(): TenantRecordId {
    return new TenantRecordId(this.tenantId);
  }
}
