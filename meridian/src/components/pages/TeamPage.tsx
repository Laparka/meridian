import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { TeamMember } from '../../types/member.ts';
import { useMemberApi } from '../../hooks/useMemberApi.ts';
import { useInvitations } from '../../hooks/useInvitations.ts';
import { useCurrentUser, useWorkspace } from '../../context/WorkspaceContext.tsx';
import { TeamHeader } from '../team/TeamHeader.tsx';
import { TeamMemberCard } from '../team/TeamMemberCard.tsx';
import { PendingRequestCard } from '../team/PendingRequestCard.tsx';
import { InvitationSection } from '../team/InvitationSection.tsx';
import { RemoveMemberModal, DeclineRequestModal } from '../team/RemoveMemberModal.tsx';

export function TeamPage() {
  const memberApi = useMemberApi();
  const currentUser = useCurrentUser();
  const workspace = useWorkspace();
  const { mode } = workspace;

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const [removeTarget, setRemoveTarget] = useState<TeamMember | null>(null);
  const [removing, setRemoving] = useState(false);
  const [declineTarget, setDeclineTarget] = useState<TeamMember | null>(null);
  const [declining, setDeclining] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const isAdmin = currentUser.workspaceRole === 'admin';
  const invitationState = useInvitations();

  const fetchMembers = useCallback(() => {
    memberApi.getMembers().then(setMembers).catch(() => { /* member list unavailable */ });
  }, [memberApi]);

  useEffect(() => { fetchMembers(); }, [fetchMembers]);

  useEffect(() => {
    setMembers((prev) => prev.map((m) => (
      m.id === currentUser.id
        ? { ...m, timezone: currentUser.timezone, collaborationWindows: currentUser.collaborationWindows }
        : m
    )));
  }, [currentUser.id, currentUser.timezone, currentUser.collaborationWindows]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.membershipStatus === 'active'),
    [members],
  );
  const pendingMembers = useMemo(
    () => members.filter((m) => m.membershipStatus === 'pending'),
    [members],
  );

  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return activeMembers;
    const q = searchQuery.toLowerCase();
    return activeMembers.filter(
      (m) => m.displayName.toLowerCase().includes(q) || (m.role && m.role.toLowerCase().includes(q)),
    );
  }, [activeMembers, searchQuery]);

  const handleApprove = async (id: string) => {
    setApprovingId(id);
    try {
      await memberApi.approveMember(id);
    } finally {
      setApprovingId(null);
      fetchMembers();
    }
  };

  const handleRejectClick = (id: string) => {
    const target = members.find((m) => m.id === id);
    if (target) setDeclineTarget(target);
  };

  const handleDeclineConfirm = async () => {
    if (!declineTarget) return;
    setDeclining(true);
    try {
      await memberApi.rejectMember(declineTarget.id);
    } finally {
      setDeclining(false);
      setDeclineTarget(null);
      fetchMembers();
    }
  };

  const handleRemoveConfirm = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await memberApi.deleteMember(removeTarget.id);
    } finally {
      setRemoving(false);
      setRemoveTarget(null);
      fetchMembers();
    }
  };

  return (
    <div data-component="TeamPage" className="flex-1 overflow-y-auto custom-scrollbar">
      <div className="mx-auto w-full max-w-2xl px-6 py-8 flex flex-col gap-6">
        <TeamHeader
          memberCount={activeMembers.length}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {isAdmin && (
          <InvitationSection
            invitations={invitationState.invitations}
            loading={invitationState.loading}
            creating={invitationState.creating}
            workspaceName={workspace.name}
            mode={mode}
            onCreateMember={invitationState.createMember}
            onCreatePublic={invitationState.createPublic}
            onRevoke={invitationState.revoke}
          />
        )}

        {isAdmin && pendingMembers.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-tertiary">pending</span>
              <h2 className="text-sm font-label font-bold text-on-surface-variant uppercase tracking-wider">
                Pending Requests
              </h2>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-tertiary-container px-1.5 text-[10px] font-bold text-on-tertiary-container">
                {pendingMembers.length}
              </span>
            </div>
            <AnimatePresence mode="popLayout">
              {pendingMembers.map((m) => (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <PendingRequestCard member={m} approving={approvingId === m.id} onApprove={handleApprove} onReject={handleRejectClick} />
                </motion.div>
              ))}
            </AnimatePresence>
          </section>
        )}

        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-label font-bold text-on-surface-variant uppercase tracking-wider">
            Members
          </h2>
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16">
              <span className="material-symbols-outlined text-4xl text-outline/30">group</span>
              <p className="text-sm text-on-surface-variant/60">
                {searchQuery ? 'No members match your search' : 'No team members yet'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {filtered.map((m) => (
                <TeamMemberCard
                  key={m.id}
                  member={m}
                  isAdmin={isAdmin}
                  viewerTz={currentUser.timezone}
                  onRemove={(id) => {
                    const target = members.find((x) => x.id === id);
                    if (target) setRemoveTarget(target);
                  }}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <RemoveMemberModal
        open={removeTarget !== null}
        memberName={removeTarget?.displayName ?? ''}
        isLoading={removing}
        onConfirm={handleRemoveConfirm}
        onClose={() => setRemoveTarget(null)}
      />
      <DeclineRequestModal
        open={declineTarget !== null}
        memberName={declineTarget?.displayName ?? ''}
        isLoading={declining}
        onConfirm={handleDeclineConfirm}
        onClose={() => setDeclineTarget(null)}
      />
    </div>
  );
}

export { TeamPage as Component };
