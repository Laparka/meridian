import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../../context/AuthContext.tsx';
import { resolveWorkspaceApi, clearWorkspaceApiCache } from '../../services/api/workspace/index.ts';
import { useToast } from '../../hooks/useToast.ts';

export function CreateWorkspacePage() {
  const { mode, userId, user } = useAuth();
  const navigate = useNavigate();
  const { success, error: showError } = useToast();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isFree = user?.plan === 'free';
  const canSubmit = name.trim().length > 0 && !submitting && !isFree;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    try {
      const wsApi = await resolveWorkspaceApi(mode, userId ?? undefined);
      const ws = await wsApi.createWorkspace({
        name: name.trim(),
        description: description.trim() || undefined,
      });
      clearWorkspaceApiCache();
      success(`Workspace "${ws.name}" created`);
      navigate(`/workspaces/${ws.slug}/schedule`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to create workspace');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      data-component="CreateWorkspacePage"
      className="flex h-screen w-full items-center justify-center bg-surface"
    >
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-6 w-full max-w-sm px-6"
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="material-symbols-outlined text-5xl text-primary/40">add_circle</span>
          <h1 className="font-headline text-2xl font-extrabold text-on-surface tracking-tight">
            Create Workspace
          </h1>
          <p className="text-sm text-on-surface-variant">
            Set up a new workspace for your team.
          </p>
          {isFree && (
            <p className="mt-2 text-sm text-error">
              Workspace creation requires a premium plan.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ws-name" className="text-sm font-medium text-on-surface">
              Name
            </label>
            <input
              id="ws-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Engineering Team"
              maxLength={100}
              autoFocus
              className="rounded-xl border border-outline-variant bg-surface-container-low px-4 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant/50 outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ws-desc" className="text-sm font-medium text-on-surface">
              Description <span className="text-on-surface-variant font-normal">(optional)</span>
            </label>
            <textarea
              id="ws-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this workspace for?"
              maxLength={500}
              rows={3}
              className="rounded-xl border border-outline-variant bg-surface-container-low px-4 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant/50 outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors resize-none"
            />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-on-primary transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Creating…' : 'Create Workspace'}
          </button>
          <Link
            to="/"
            className="text-center text-sm font-medium text-primary hover:text-primary/80 transition-colors cursor-pointer"
          >
            Return home
          </Link>
        </div>
      </form>
    </div>
  );
}
