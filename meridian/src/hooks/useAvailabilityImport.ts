import { useCallback, useRef, useState } from 'react';
import type { MeridianExport } from '../lib/meridian-file.ts';
import { parseMeridianFile } from '../lib/meridian-file.ts';
import { applyImport } from '../services/api/calendar/import.ts';
import { useWorkspace } from '../context/WorkspaceContext.tsx';
import { useWorkspaces } from '../context/WorkspaceContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useMemberApi } from './useMemberApi.ts';
import { useToast } from './useToast.ts';

export type ItemClassification = 'workspace_mismatch' | 'replace_own' | 'replace_other' | 'new_member';

export interface ImportBatchItem {
  data: MeridianExport;
  classification: ItemClassification;
  existingMemberName?: string;
}

export interface ImportBatch {
  items: ImportBatchItem[];
  errors: string[];
}

export type ImportStep = 'idle' | 'reviewing';

interface UseAvailabilityImportReturn {
  step: ImportStep;
  batch: ImportBatch | null;
  triggerFileInput: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  handleFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  confirmImport: () => void;
  cancelImport: () => void;
}

export function useAvailabilityImport(): UseAvailabilityImportReturn {
  const workspace = useWorkspace();
  const { resetWorkspace } = useWorkspaces();
  const { userId } = useAuth();
  const { mode } = workspace;
  const memberApi = useMemberApi();
  const { success: toastSuccess, error: toastError } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<ImportStep>('idle');
  const [batch, setBatch] = useState<ImportBatch | null>(null);

  const resetState = useCallback(() => {
    setStep('idle');
    setBatch(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const applyAll = useCallback((items: ImportBatchItem[]) => {
    for (const item of items) {
      applyImport(mode, userId!, workspace.id, item.data);
    }
    resetWorkspace();
    const count = items.length;
    toastSuccess(`Imported availability from ${count} file${count === 1 ? '' : 's'}`);
    resetState();
  }, [mode, userId, workspace.id, resetWorkspace, toastSuccess, resetState]);

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const errors: string[] = [];
    const parsed: MeridianExport[] = [];

    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        const result = parseMeridianFile(text);
        if (result.ok) {
          parsed.push(result.data);
        } else {
          errors.push(`${file.name}: ${result.error}`);
        }
      } catch {
        errors.push(`${file.name}: Failed to read file`);
      }
    }

    if (parsed.length === 0) {
      toastError(errors.length === 1 ? errors[0] : `All ${errors.length} files failed to parse`);
      resetState();
      return;
    }

    try {
      const items = await Promise.all(
        parsed.map(async (data): Promise<ImportBatchItem> => {
          const wsMismatch = data.workspace.id !== workspace.id;
          if (wsMismatch) {
            return { data, classification: 'workspace_mismatch' };
          }

          if (data.author.userId === userId) {
            return { data, classification: 'replace_own' };
          }

          const member = await memberApi.getMemberById(data.author.userId);
          if (member) {
            return { data, classification: 'replace_other', existingMemberName: member.displayName };
          }

          return { data, classification: 'new_member' };
        }),
      );

      const hasConflicts = items.some((i) => i.classification !== 'new_member');

      if (!hasConflicts) {
        applyAll(items);
      } else {
        setBatch({ items, errors });
        setStep('reviewing');
      }
    } catch {
      toastError('Failed to classify imported files');
      resetState();
    }
  }, [workspace.id, userId, memberApi, toastError, resetState, applyAll]);

  const confirmImport = useCallback(() => {
    if (!batch || !userId) return;
    applyAll(batch.items);
  }, [batch, userId, applyAll]);

  const cancelImport = useCallback(() => {
    resetState();
  }, [resetState]);

  const triggerFileInput = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  return {
    step,
    batch,
    triggerFileInput,
    fileInputRef,
    handleFileChange,
    confirmImport,
    cancelImport,
  };
}
