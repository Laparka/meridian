import type { ImportStep, ImportBatch, ImportBatchItem, ItemClassification } from '../../hooks/useAvailabilityImport.ts';
import { Modal } from '../ui/Modal.tsx';

interface ImportConfirmModalProps {
  step: ImportStep;
  batch: ImportBatch | null;
  onConfirm: () => void;
  onCancel: () => void;
}

const CLASSIFICATION_META: Record<ItemClassification, { icon: string; label: string }> = {
  workspace_mismatch: { icon: 'swap_horiz', label: 'Different workspace' },
  replace_own: { icon: 'sync', label: 'Replaces your availability' },
  replace_other: { icon: 'person', label: 'Replaces existing member' },
  new_member: { icon: 'person_add', label: 'New member' },
};

const GROUP_ORDER: ItemClassification[] = ['workspace_mismatch', 'replace_own', 'replace_other', 'new_member'];

export function ImportConfirmModal({ step, batch, onConfirm, onCancel }: ImportConfirmModalProps) {
  const open = step === 'reviewing' && batch !== null;
  if (!open || !batch) return null;

  const grouped = new Map<ItemClassification, ImportBatchItem[]>();
  for (const item of batch.items) {
    const list = grouped.get(item.classification) ?? [];
    list.push(item);
    grouped.set(item.classification, list);
  }

  const totalEntries = batch.items.reduce((sum, i) => sum + i.data.availability.length, 0);

  return (
    <Modal open={open} onClose={onCancel}>
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-tertiary/10">
            <span className="material-symbols-outlined text-xl text-tertiary">upload_file</span>
          </span>
          <div>
            <h2 className="text-lg font-bold text-on-surface">Import Availability</h2>
            <p className="text-xs text-on-surface-variant">
              {batch.items.length} file{batch.items.length === 1 ? '' : 's'} &bull; {totalEntries} entries
            </p>
          </div>
        </div>

        {batch.errors.length > 0 && (
          <div className="rounded-xl bg-error/10 p-3 text-xs text-error">
            <span className="font-semibold">{batch.errors.length} file{batch.errors.length === 1 ? '' : 's'} failed to parse</span>
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              {batch.errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-3 max-h-64 overflow-y-auto">
          {GROUP_ORDER.filter((c) => grouped.has(c)).map((classification) => {
            const items = grouped.get(classification)!;
            const meta = CLASSIFICATION_META[classification];

            return (
              <div key={classification}>
                <div className="flex items-center gap-1.5 mb-1.5">
                  <span className="material-symbols-outlined text-sm text-on-surface-variant">{meta.icon}</span>
                  <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wide">{meta.label}</span>
                </div>
                <div className="space-y-1">
                  {items.map((item) => (
                    <div
                      key={`${item.data.author.userId}-${item.data.workspace.id}`}
                      className="flex items-center justify-between rounded-lg bg-surface-container px-3 py-2"
                    >
                      <div className="min-w-0">
                        <span className="text-sm text-on-surface truncate block">
                          {item.existingMemberName ?? item.data.author.displayName}
                        </span>
                        {item.classification === 'workspace_mismatch' && (
                          <span className="text-[11px] text-on-surface-variant">
                            from &ldquo;{item.data.workspace.name}&rdquo;
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-on-surface-variant whitespace-nowrap ml-3">
                        {item.data.availability.length} entries
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary/90 transition-colors cursor-pointer"
          >
            Import All ({batch.items.length})
          </button>
        </div>
      </div>
    </Modal>
  );
}
