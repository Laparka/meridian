import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';

interface RevokeInvitationModalProps {
  open: boolean;
  label: string;
  isLoading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function RevokeInvitationModal({ open, label, isLoading, onConfirm, onClose }: RevokeInvitationModalProps) {
  return (
    <Modal open={open} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-2xl text-error">link_off</span>
          <h2 className="font-headline text-lg font-bold text-on-surface">Revoke Invitation</h2>
        </div>

        <p className="text-sm text-on-surface-variant">
          Are you sure you want to revoke the invitation for{' '}
          <strong className="text-on-surface">{label}</strong>?
          The link will no longer work.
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
            Revoke
          </Button>
        </div>
      </div>
    </Modal>
  );
}
