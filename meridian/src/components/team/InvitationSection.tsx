import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Invitation } from '../../types/invitation.ts';
import type { ApiMode } from '../../types/auth.ts';
import { Button } from '../ui/Button.tsx';
import { CreateInvitationModal } from './CreateInvitationModal.tsx';
import { InvitationCard } from './InvitationCard.tsx';
import { RevokeInvitationModal } from './RevokeInvitationModal.tsx';

interface InvitationSectionProps {
  invitations: Invitation[];
  loading: boolean;
  creating: boolean;
  workspaceName: string;
  mode: ApiMode;
  onCreateMember: (params: {
    email: string;
    description?: string;
    expiresAtUtc?: string;
    requiresApproval: boolean;
  }) => Promise<void>;
  onCreatePublic: (params: {
    description?: string;
    expiresAtUtc?: string;
    maxUses?: number;
    requiresApproval: boolean;
  }) => Promise<void>;
  onRevoke: (id: string) => Promise<void>;
}

export function InvitationSection({
  invitations, loading, creating, workspaceName, mode,
  onCreateMember, onCreatePublic, onRevoke,
}: InvitationSectionProps) {
  const [expanded, setExpanded] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<Invitation | null>(null);
  const [revoking, setRevoking] = useState(false);

  const visible = useMemo(
    () => invitations.filter((inv) => !(inv.email && inv.status === 'accepted')),
    [invitations],
  );

  const handleRevokeConfirm = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await onRevoke(revokeTarget.id);
    } finally {
      setRevoking(false);
      setRevokeTarget(null);
    }
  };

  return (
    <section data-component="InvitationSection" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 cursor-pointer"
        >
          <span className="material-symbols-outlined text-lg text-primary transition-transform"
            style={{ transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)' }}
          >
            expand_more
          </span>
          <h2 className="text-sm font-label font-bold text-on-surface-variant uppercase tracking-wider">
            Invitations
          </h2>
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary/10 px-1.5 text-[10px] font-bold text-primary">
            {visible.length}
          </span>
        </button>

        <div className="ml-auto">
          <Button icon="add" size="sm" onClick={() => setCreateOpen(true)}>
            Create Invitation
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="flex flex-col gap-3">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <span className="material-symbols-outlined animate-spin text-2xl text-primary">progress_activity</span>
            </div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-8">
              <span className="material-symbols-outlined text-3xl text-outline/30">mail</span>
              <p className="text-sm text-on-surface-variant/60">No invitations yet</p>
            </div>
          ) : (
            <AnimatePresence mode="popLayout">
              {visible.map((inv) => (
                <motion.div
                  key={inv.id}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <InvitationCard
                    invitation={inv}
                    workspaceName={workspaceName}
                    mode={mode}
                    onRevoke={(id) => {
                      const target = invitations.find((i) => i.id === id);
                      if (target) setRevokeTarget(target);
                    }}
                  />
                </motion.div>
              ))}
            </AnimatePresence>
          )}
        </div>
      )}

      <CreateInvitationModal
        open={createOpen}
        creating={creating}
        workspaceName={workspaceName}
        onCreateMember={onCreateMember}
        onCreatePublic={onCreatePublic}
        onClose={() => setCreateOpen(false)}
      />

      <RevokeInvitationModal
        open={revokeTarget !== null}
        label={revokeTarget?.email ?? 'Public link'}
        isLoading={revoking}
        onConfirm={handleRevokeConfirm}
        onClose={() => setRevokeTarget(null)}
      />
    </section>
  );
}
