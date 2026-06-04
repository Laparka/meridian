import { useCallback, useState } from 'react';
import { useCalendarApi } from './useCalendarApi.ts';
import { useWorkspace } from '../context/WorkspaceContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { buildExport, downloadMeridianFile } from '../lib/meridian-file.ts';
import { useToast } from './useToast.ts';
import type { ApiMode } from '../types/auth.ts';

async function getTenantName(mode: ApiMode, userId: string | null): Promise<string> {
  if (mode === 'mock') {
    const { getTenantById, DEFAULT_TENANT_ID } = await import('../services/api/mock/mock-store.ts');
    return getTenantById(DEFAULT_TENANT_ID)?.name ?? 'Demo Organization';
  }
  if (mode === 'local' && userId) {
    const { getLocalStore } = await import('../services/api/local/local-store.ts');
    const store = getLocalStore(userId);
    const tenantId = store.getDefaultTenantId();
    return store.getTenantById(tenantId)?.name ?? 'Local';
  }
  return 'Unknown';
}

interface UseAvailabilityExportReturn {
  exportAvailability: () => Promise<void>;
  exporting: boolean;
}

export function useAvailabilityExport(): UseAvailabilityExportReturn {
  const calendarApi = useCalendarApi();
  const workspace = useWorkspace();
  const { userId, user } = useAuth();
  const { mode } = workspace;
  const { success: toastSuccess, error: toastError } = useToast();
  const [exporting, setExporting] = useState(false);

  const exportAvailability = useCallback(async () => {
    setExporting(true);
    try {
      const availability = await calendarApi.getAuthorAvailability();
      const tenantName = await getTenantName(mode, userId);
      const data = buildExport(workspace, tenantName, userId!, user!.displayName, availability, user?.timezone);
      downloadMeridianFile(data, workspace.slug);
      toastSuccess('Availability exported');
    } catch {
      toastError('Failed to export availability');
    } finally {
      setExporting(false);
    }
  }, [calendarApi, workspace, mode, userId, user, toastSuccess, toastError]);

  return { exportAvailability, exporting };
}
