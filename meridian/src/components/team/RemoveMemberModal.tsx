import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';

interface RemoveMemberModalProps {
  open: boolean;
  memberName: string;
  isLoading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function RemoveMemberModal({ open, memberName, isLoading, onConfirm, onClose }: RemoveMemberModalProps) {
  return (
    <Modal open={open} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-2xl text-error">person_remove</span>
          <h2 className="font-headline text-lg font-bold text-on-surface">Remove Member</h2>
        </div>

        <p className="text-sm text-on-surface-variant">
          Are you sure you want to remove <strong className="text-on-surface">{memberName}</strong> from
          this workspace? They will lose access to all shared availability data.
        </p>

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isLoading={isLoading}
            onClick={onConfirm}
          >
            Remove
          </Button>
        </div>
      </div>
    </Modal>
  );
}

interface DeclineRequestModalProps {
  open: boolean;
  memberName: string;
  isLoading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function DeclineRequestModal({ open, memberName, isLoading, onConfirm, onClose }: DeclineRequestModalProps) {
  return (
    <Modal open={open} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-2xl text-error">block</span>
          <h2 className="font-headline text-lg font-bold text-on-surface">Decline Request</h2>
        </div>

        <p className="text-sm text-on-surface-variant">
          Are you sure you want to decline the join request from <strong className="text-on-surface">{memberName}</strong>?
          They will not be added to this workspace.
        </p>

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isLoading={isLoading}
            onClick={onConfirm}
          >
            Decline
          </Button>
        </div>
      </div>
    </Modal>
  );
}
