import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import type { InvitationStatus } from '../../types/invitation.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useInvitationPageState } from '../../hooks/useInvitationPageState.ts';
import { DEMO_GUEST } from '../../services/api/invite/demo-guest.ts';
import { Button } from '../ui/Button.tsx';

function StatusBadge({ status }: { status: InvitationStatus }) {
  const styles: Record<InvitationStatus, string> = {
    active: 'bg-tertiary-container text-on-tertiary-container',
    accepted: 'bg-primary-container text-on-primary-container',
    revoked: 'bg-error-container text-on-error-container',
    expired: 'bg-surface-container-highest text-on-surface-variant',
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider ${styles[status]}`}>
      {status}
    </span>
  );
}

function CenteredCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-surface px-4">
      <div className="w-full max-w-md rounded-3xl bg-surface-container p-8 shadow-lg">
        {children}
      </div>
    </div>
  );
}

interface InvitationPageProps {
  code: string;
}

export function InvitationPage({ code }: InvitationPageProps) {
  const navigate = useNavigate();
  const { loginRedirect } = useAuth();
  const {
    state,
    linkMode,
    isPreviewOnly,
    isAuthenticated,
    handleAccept,
    handleDecline,
    goHome,
  } = useInvitationPageState(code, navigate);

  useEffect(() => {
    if (state.phase === 'joined') {
      navigate(`/workspaces/${state.slug}/schedule`, { replace: true });
    }
  }, [state, navigate]);

  if (state.phase === 'loading') {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-surface">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <span className="font-label text-sm text-on-surface-variant">Loading invitation…</span>
        </div>
      </div>
    );
  }

  if (state.phase === 'error') {
    return (
      <CenteredCard>
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="material-symbols-outlined text-4xl text-error">link_off</span>
          <h1 className="font-headline text-xl font-bold text-on-surface">Invalid Invitation</h1>
          <p className="text-sm text-on-surface-variant">{state.message}</p>
          <Button variant="secondary" onClick={goHome}>Go Home</Button>
        </div>
      </CenteredCard>
    );
  }

  if (state.phase === 'inactive') {
    const labels: Record<string, string> = {
      accepted: 'This invitation has already been accepted.',
      revoked: 'This invitation has been revoked by the workspace admin.',
      expired: 'This invitation has expired.',
    };
    return (
      <CenteredCard>
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="material-symbols-outlined text-4xl text-on-surface-variant">event_busy</span>
          <h1 className="font-headline text-xl font-bold text-on-surface">Invitation Unavailable</h1>
          <StatusBadge status={state.status} />
          <p className="text-sm text-on-surface-variant">{labels[state.status] ?? 'This invitation is no longer available.'}</p>
          <Button variant="secondary" onClick={goHome}>Go Home</Button>
        </div>
      </CenteredCard>
    );
  }

  if (state.phase === 'joined') {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-surface">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <span className="font-label text-sm text-on-surface-variant">Joining workspace…</span>
        </div>
      </div>
    );
  }

  if (state.phase === 'pending_approval') {
    return (
      <CenteredCard>
        <div className="flex flex-col items-center gap-5 text-center">
          <span className="material-symbols-outlined text-4xl text-tertiary">hourglass_top</span>
          <h1 className="font-headline text-xl font-bold text-on-surface">Request Submitted</h1>
          <p className="text-sm text-on-surface-variant">
            Your request to join <strong className="text-on-surface">{state.workspaceName}</strong> has
            been submitted. The workspace admin will review it.
          </p>
          <Button variant="secondary" onClick={goHome}>Go Home</Button>
        </div>
      </CenteredCard>
    );
  }

  const info = state.info;
  const isAccepting = state.phase === 'accepting';

  return (
    <CenteredCard>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="material-symbols-outlined text-4xl text-primary">mail</span>
          <h1 className="font-headline text-2xl font-bold text-on-surface">You're Invited</h1>
        </div>

        {isPreviewOnly && (
          <div className="flex items-center gap-3 rounded-2xl bg-tertiary-container/40 p-4">
            <span className="material-symbols-outlined text-lg text-tertiary shrink-0">info</span>
            <p className="text-xs text-on-surface-variant">
              <strong className="text-on-surface">Preview only.</strong>{' '}
              Invitation links are functional on the Premium plan.
              You are in local mode.
            </p>
          </div>
        )}

        {state.phase === 'accept_error' && (
          <div className="flex items-center gap-3 rounded-2xl bg-error-container/40 p-4">
            <span className="material-symbols-outlined text-lg text-error shrink-0">error</span>
            <p className="text-xs text-on-error-container">{state.message}</p>
          </div>
        )}

        <div className="flex flex-col gap-3 rounded-2xl bg-surface-container-highest p-4">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-lg text-primary">workspaces</span>
            <span className="font-label text-sm font-bold text-on-surface">{info.workspaceName}</span>
          </div>
          {info.workspaceDescription && (
            <p className="text-xs text-on-surface-variant">{info.workspaceDescription}</p>
          )}
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-lg text-on-surface-variant">person</span>
            <span className="text-sm text-on-surface-variant">Invited by <strong className="text-on-surface">{info.inviterName}</strong></span>
          </div>
          {info.expiresAtUtc && (
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-on-surface-variant">schedule</span>
              <span className="text-xs text-on-surface-variant">
                Expires {new Date(info.expiresAtUtc).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
            </div>
          )}
          {info.requiresApproval && (
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-tertiary">verified_user</span>
              <span className="text-xs text-tertiary font-medium">Requires admin approval</span>
            </div>
          )}
        </div>

        {info.description && (
          <div className="rounded-2xl bg-primary-container/30 p-4">
            <p className="text-sm text-on-surface italic">"{info.description}"</p>
          </div>
        )}

        {!isAuthenticated && !isPreviewOnly ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 rounded-2xl bg-primary-container/30 p-4">
              <span className="material-symbols-outlined text-lg text-primary shrink-0">login</span>
              <p className="text-xs text-on-surface-variant">
                <strong className="text-on-surface">Sign in to continue.</strong>{' '}
                You need to be signed in to accept this invitation.
              </p>
            </div>
            <Button fullWidth size="lg" onClick={loginRedirect}>
              Sign in with Google
            </Button>
            <Button fullWidth size="md" variant="ghost" onClick={goHome}>
              Go Home
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <Button
                fullWidth
                size="lg"
                onClick={handleAccept}
                disabled={isPreviewOnly || isAccepting}
                isLoading={isAccepting}
              >
                {isAccepting ? 'Accepting…' : 'Accept Invitation'}
              </Button>
              <Button
                fullWidth
                size="md"
                variant="ghost"
                onClick={handleDecline}
                disabled={isPreviewOnly || isAccepting}
              >
                Decline
              </Button>
            </div>

            {linkMode === 'mock' && (
              <p className="text-center text-[10px] text-on-surface-variant/60">
                Demo mode: accepting as <strong>{DEMO_GUEST.displayName}</strong>
              </p>
            )}
          </>
        )}
      </div>
    </CenteredCard>
  );
}
