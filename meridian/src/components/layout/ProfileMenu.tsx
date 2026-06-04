import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cn, getInitials } from '../../lib/utils.ts';
import { useWorkspace, useWorkspaces } from '../../context/WorkspaceContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { clearAllLocalData } from '../../services/api/local/storage.ts';
import { resetLocalStore } from '../../services/api/local/local-store.ts';
import { resetMockStore } from '../../services/api/mock/mock-store.ts';
import { useAvailabilityExport } from '../../hooks/useAvailabilityExport.ts';
import { useAvailabilityImport } from '../../hooks/useAvailabilityImport.ts';
import { ImportConfirmModal } from './ImportConfirmModal.tsx';
import { Modal } from '../ui/Modal.tsx';
import { LEGAL_PAGES, LINKEDIN_URL } from '../../lib/app-meta.ts';

interface ProfileMenuProps {
  displayName: string;
  isMobile: boolean;
}

export function ProfileMenu({ displayName, isMobile }: ProfileMenuProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const { logout } = useAuth();
  const workspace = useWorkspace();
  const { mode } = workspace;
  const { resetWorkspace } = useWorkspaces();
  const { exportAvailability, exporting } = useAvailabilityExport();
  const importState = useAvailabilityImport();

  const isOffline = mode === 'local' || mode === 'mock';
  const showResetInMenu = isMobile && isOffline;
  const isLocal = mode === 'local';
  const resetTitle = isLocal ? 'Reset Your Data' : 'Reset Demo';
  const resetDescription = isLocal
    ? 'This will permanently delete all your availability, team members, and workspace data. You\'ll start fresh with an empty grid.'
    : 'This will reload the app and restore all demo data to its original state. Any changes you made during this session will be lost.';

  const handleResetConfirm = () => {
    setResetConfirmOpen(false);
    clearAllLocalData();
    resetLocalStore();
    resetMockStore();
    resetWorkspace();
  };

  const menuItem = 'flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-on-surface hover:bg-surface-container transition-colors cursor-pointer';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className={cn(
          'rounded-full bg-primary flex items-center justify-center cursor-pointer',
          isMobile ? 'w-7 h-7' : 'w-8 h-8',
        )}
      >
        <span className="text-xs font-bold text-on-primary">{getInitials(displayName)}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-1.5 min-w-[200px] rounded-xl border border-outline-variant/30 bg-surface-container-lowest ambient-shadow overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-outline-variant/20">
              <span className="text-sm font-semibold text-on-surface block truncate">{displayName}</span>
              <span className="text-xs text-on-surface-variant">{mode === 'local' ? 'Local mode' : mode === 'mock' ? 'Demo mode' : 'Online'}</span>
            </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setOpen(false);
              navigate(`/workspaces/${workspace.slug}/settings`);
            }}
            className={menuItem}
          >
            <span className="material-symbols-outlined text-base">settings</span>
            Settings
          </button>

          {isOffline && (
            <>
              <div className="border-t border-outline-variant/15 mx-2" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { setOpen(false); exportAvailability(); }}
                disabled={exporting}
                className={cn(menuItem, exporting && 'opacity-50 pointer-events-none')}
              >
                <span className="material-symbols-outlined text-base">download</span>
                Export Availability
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { setOpen(false); importState.triggerFileInput(); }}
                className={menuItem}
              >
                <span className="material-symbols-outlined text-base">upload</span>
                Import Availability
              </button>
            </>
          )}

          {showResetInMenu && (
            <>
              <div className="border-t border-outline-variant/15 mx-2" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { setOpen(false); setResetConfirmOpen(true); }}
                className={menuItem}
              >
                <span className="material-symbols-outlined text-base">restart_alt</span>
                {resetTitle}
              </button>
            </>
          )}

          <div className="border-t border-outline-variant/15 mx-2" />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { setOpen(false); logout(); }}
            className={menuItem}
          >
            <span className="material-symbols-outlined text-base">logout</span>
            Sign out
          </button>

          <div className="border-t border-outline-variant/15 mx-2 mt-1" />
          {LEGAL_PAGES.map((page) => (
            <a
              key={page.href}
              href={page.href}
              className="flex w-full items-center gap-2.5 px-3.5 py-1.5 text-[11px] text-on-surface-variant/50 hover:text-primary transition-colors"
            >
              {page.label}
            </a>
          ))}
          <a
            href={LINKEDIN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center gap-2 px-3.5 py-1.5 pb-2.5 text-[11px] text-on-surface-variant/50 hover:text-primary transition-colors"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.38-1.85 3.61 0 4.27 2.38 4.27 5.47v6.27zM5.34 7.43a2.07 2.07 0 1 1 0-4.14 2.07 2.07 0 0 1 0 4.14zM7.12 20.45H3.56V9h3.56v11.45z" />
            </svg>
            LinkedIn
          </a>
        </div>
      )}

      <input
        ref={importState.fileInputRef}
        type="file"
        accept=".meridian"
        multiple
        className="hidden"
        onChange={importState.handleFileChange}
      />

      <ImportConfirmModal
        step={importState.step}
        batch={importState.batch}
        onConfirm={importState.confirmImport}
        onCancel={importState.cancelImport}
      />

      {showResetInMenu && (
        <Modal open={resetConfirmOpen} onClose={() => setResetConfirmOpen(false)}>
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-error/10">
                <span className="material-symbols-outlined text-xl text-error">restart_alt</span>
              </span>
              <h2 className="text-lg font-bold text-on-surface">{resetTitle}</h2>
            </div>
            <p className="text-sm text-on-surface-variant leading-relaxed">{resetDescription}</p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="rounded-xl px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetConfirm}
                className="rounded-xl bg-error px-4 py-2 text-sm font-semibold text-on-error hover:bg-error/90 transition-colors cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
