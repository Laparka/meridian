import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { CollaborationWindow } from '../../types/member.ts';
import { useCurrentUser, useWorkspaceContext } from '../../context/WorkspaceContext.tsx';
import { useMemberApi } from '../../hooks/useMemberApi.ts';
import { useToast } from '../../hooks/useToast.ts';
import { TimezonePicker } from '../ui/TimezonePicker.tsx';
import { CollaborationTimeSection } from '../settings/CollaborationTimeSection.tsx';

export function SettingsPage() {
  const navigate = useNavigate();
  const { slug } = useParams();
  const currentUser = useCurrentUser();
  const { updateCurrentUser } = useWorkspaceContext();
  const memberApi = useMemberApi();
  const { success: toastSuccess, error: toastError } = useToast();
  const [saving, setSaving] = useState(false);
  const [savingWindows, setSavingWindows] = useState(false);

  const initialWindows = useMemo<CollaborationWindow[]>(
    () => currentUser.collaborationWindows ?? [],
    [currentUser.collaborationWindows],
  );

  const handleTimezoneChange = useCallback(async (tz: string) => {
    setSaving(true);
    try {
      await memberApi.updateTimezone(tz);
      updateCurrentUser({ timezone: tz });
      toastSuccess(`Timezone updated to ${tz}`);
    } catch {
      toastError('Failed to update timezone');
    } finally {
      setSaving(false);
    }
  }, [memberApi, updateCurrentUser, toastSuccess, toastError]);

  const handleWindowsSave = useCallback(async (windows: CollaborationWindow[]) => {
    setSavingWindows(true);
    try {
      await memberApi.updateCollaborationWindows(windows);
      updateCurrentUser({ collaborationWindows: windows });
      toastSuccess('Collaboration time updated');
    } catch {
      toastError('Failed to update collaboration time');
    } finally {
      setSavingWindows(false);
    }
  }, [memberApi, updateCurrentUser, toastSuccess, toastError]);

  return (
    <div data-component="SettingsPage" className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6">
        <div className="mb-8 flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/workspaces/${slug}/schedule`)}
            className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-surface-container-high"
            aria-label="Back to Schedule"
          >
            <span className="material-symbols-outlined text-xl">arrow_back</span>
          </button>
          <h1 className="text-xl font-headline font-bold">Settings</h1>
        </div>

        <section className="rounded-2xl border border-outline-variant/20 bg-surface-container-low p-5 sm:p-6">
          <h2 className="mb-1 text-base font-headline font-semibold">Your timezone</h2>
          <p className="mb-4 text-sm text-on-surface-variant">
            This determines how availability times are displayed on the schedule grid.
          </p>

          <TimezonePicker value={currentUser.timezone} onChange={handleTimezoneChange} />

          {saving && (
            <p className="mt-3 text-xs text-on-surface-variant animate-pulse">Saving…</p>
          )}
        </section>

        <CollaborationTimeSection
          initial={initialWindows}
          timezone={currentUser.timezone}
          saving={savingWindows}
          onSave={handleWindowsSave}
        />

        <section className="mt-6 rounded-2xl border border-outline-variant/20 bg-surface-container-low p-5 sm:p-6">
          <h2 className="mb-1 text-base font-headline font-semibold text-on-surface-variant/50">Notifications</h2>
          <p className="text-sm text-on-surface-variant/40">Coming soon</p>
        </section>
      </div>
    </div>
  );
}

export { SettingsPage as Component };
