import type { IRecordMapper } from './base';
import { TenantRecordMapper } from './tenant/mapper';
import { UserProfileRecordMapper } from './user-profile/mapper';
import { WorkspaceRecordMapper } from './workspace-record/mapper';
import { WorkspaceMemberRecordMapper } from './workspace-member/mapper';
import { AvailabilityRecordMapper } from './availability/mapper';
import { UnavailabilityRecordMapper } from './unavailability/mapper';
import { InvitationRecordMapper } from './invitation/mapper';

export class MapperRegistry {
  private mappers = new Map<string, IRecordMapper<unknown>>();

  register<TRecord>(typeId: string, mapper: IRecordMapper<TRecord>): void {
    this.mappers.set(typeId, mapper as IRecordMapper<unknown>);
  }

  resolve<TRecord>(typeId: string): IRecordMapper<TRecord> {
    const mapper = this.mappers.get(typeId);
    if (!mapper) {
      throw new Error(`No mapper registered for record type: ${typeId}`);
    }
    return mapper as IRecordMapper<TRecord>;
  }
}

export const mapperRegistry = new MapperRegistry();

export function registerAllMappers(): void {
  mapperRegistry.register('TenantRecord', new TenantRecordMapper());
  mapperRegistry.register('UserProfileRecord', new UserProfileRecordMapper());
  mapperRegistry.register('WorkspaceRecord', new WorkspaceRecordMapper());
  mapperRegistry.register('WorkspaceMemberRecord', new WorkspaceMemberRecordMapper());
  mapperRegistry.register('AvailabilityRecord', new AvailabilityRecordMapper());
  mapperRegistry.register('UnavailabilityRecord', new UnavailabilityRecordMapper());
  mapperRegistry.register('InvitationRecord', new InvitationRecordMapper());
}

registerAllMappers();
