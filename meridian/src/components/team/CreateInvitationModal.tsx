import { useCallback, useState } from 'react';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { InputField } from '../ui/InputField.tsx';
import { cn } from '../../lib/utils.ts';
import type { CreateMemberInvitationRequest, CreatePublicInvitationRequest } from '../../services/api/invite/types.ts';

type InviteMode = 'public' | 'email';

interface CreateInvitationModalProps {
  open: boolean;
  creating: boolean;
  workspaceName: string;
  onCreateMember: (params: CreateMemberInvitationRequest) => Promise<void>;
  onCreatePublic: (params: CreatePublicInvitationRequest) => Promise<void>;
  onClose: () => void;
}

function tomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function CreateInvitationModal({
  open, creating, workspaceName,
  onCreateMember, onCreatePublic, onClose,
}: CreateInvitationModalProps) {
  const [mode, setMode] = useState<InviteMode>('public');
  const [email, setEmail] = useState('');
  const [hasExpiration, setHasExpiration] = useState(false);
  const [expirationDate, setExpirationDate] = useState(tomorrowISO);
  const [maxUsesText, setMaxUsesText] = useState('');
  const [requiresApproval, setRequiresApproval] = useState(false);

  const resetForm = useCallback(() => {
    setMode('public');
    setEmail('');
    setHasExpiration(false);
    setExpirationDate(tomorrowISO());
    setMaxUsesText('');
    setRequiresApproval(false);
  }, []);

  const handleClose = useCallback(() => {
    onClose();
    resetForm();
  }, [onClose, resetForm]);

  const handleSubmit = useCallback(async () => {
    const expiresAtUtc = hasExpiration ? new Date(`${expirationDate}T23:59:59.999Z`).toISOString() : undefined;

    if (mode === 'email') {
      const trimmed = email.trim();
      if (!trimmed) return;
      await onCreateMember({ email: trimmed, requiresApproval, expiresAtUtc });
    } else {
      const maxUses = maxUsesText.trim() ? parseInt(maxUsesText, 10) : undefined;
      await onCreatePublic({
        requiresApproval,
        expiresAtUtc,
        maxUses: maxUses && maxUses > 0 ? maxUses : undefined,
      });
    }
    handleClose();
  }, [mode, email, hasExpiration, expirationDate, maxUsesText, requiresApproval, onCreateMember, onCreatePublic, handleClose]);

  const canSubmit = mode === 'public' || email.trim().length > 0;

  return (
    <Modal open={open} onClose={handleClose}>
      <div data-component="CreateInvitationModal" className="flex flex-col gap-5">
        <h2 className="font-headline text-lg font-bold text-on-surface">
          Create Invitation
        </h2>

        <div className="flex rounded-xl bg-surface-container p-1 gap-1">
          <button
            type="button"
            onClick={() => setMode('public')}
            className={cn(
              'flex-1 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer',
              mode === 'public'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-on-surface-variant hover:bg-surface-container-highest',
            )}
          >
            <span className="material-symbols-outlined text-sm">link</span>
            Public Link
          </button>
          <button
            type="button"
            onClick={() => setMode('email')}
            className={cn(
              'flex-1 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer',
              mode === 'email'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-on-surface-variant hover:bg-surface-container-highest',
            )}
          >
            <span className="material-symbols-outlined text-sm">mail</span>
            Specific Person
          </button>
        </div>

        {mode === 'public' ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-on-surface-variant">
              Anybody with this link can join the <strong className="text-on-surface">{workspaceName}</strong> workspace.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="inv-max-uses" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                Max uses
              </label>
              <input
                id="inv-max-uses"
                type="number"
                min="1"
                placeholder="Unlimited"
                value={maxUsesText}
                onChange={(e) => setMaxUsesText(e.target.value)}
                className="w-full rounded-xl border border-outline-variant/40 bg-surface-container px-3 py-2 text-sm text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors placeholder:text-on-surface-variant/50"
              />
            </div>
          </div>
        ) : (
          <InputField
            label="Email"
            leadingIcon="mail"
            placeholder="recipient@example.com"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}

        <div className="space-y-2">
          <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Expiration</span>
          <div className="flex rounded-xl bg-surface-container p-1 gap-1">
            <button
              type="button"
              onClick={() => setHasExpiration(false)}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer',
                !hasExpiration
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:bg-surface-container-highest',
              )}
            >
              Never
            </button>
            <button
              type="button"
              onClick={() => setHasExpiration(true)}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer',
                hasExpiration
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:bg-surface-container-highest',
              )}
            >
              On date
            </button>
          </div>
          {hasExpiration && (
            <input
              type="date"
              value={expirationDate}
              min={tomorrowISO()}
              onChange={(e) => setExpirationDate(e.target.value)}
              className="w-full rounded-xl border border-outline-variant/40 bg-surface-container px-3 py-2 text-sm text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary cursor-pointer transition-colors"
            />
          )}
        </div>

        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={requiresApproval}
            onChange={(e) => setRequiresApproval(e.target.checked)}
            className="h-4 w-4 rounded border-outline-variant accent-primary cursor-pointer"
          />
          <span className="text-sm text-on-surface-variant">Requires admin approval to join</span>
        </label>

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="ghost" size="sm" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            icon="send"
            size="sm"
            isLoading={creating}
            disabled={!canSubmit}
            onClick={handleSubmit}
          >
            Create Invitation
          </Button>
        </div>
      </div>
    </Modal>
  );
}
