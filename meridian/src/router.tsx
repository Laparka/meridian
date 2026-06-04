import {
  createBrowserRouter,
  Link,
  Navigate,
  redirect,
  useParams,
  useSearchParams,
} from 'react-router';
import type { LoaderFunctionArgs } from 'react-router';
import { useAuth, authStateRef, logoutSignal } from './context/AuthContext.tsx';
import { AuthLayout } from './components/layout/AuthLayout.tsx';
import { WorkspaceLayout } from './components/layout/WorkspaceLayout.tsx';
import { LoginPage } from './components/pages/LoginPage.tsx';
import { AuthCallbackPage } from './components/pages/AuthCallbackPage.tsx';
import { MembershipPage } from './components/pages/MembershipPage.tsx';
import { CreateWorkspacePage } from './components/pages/CreateWorkspacePage.tsx';
import { InvitationPage } from './components/pages/InvitationPage.tsx';
import { NotFoundPage } from './components/pages/NotFoundPage.tsx';
import { LOCAL_KEYS } from './lib/storage-keys.ts';
import { resolveWorkspaceApi } from './services/api/workspace/index.ts';
import type { ApiMode, AuthMeResponse } from './types/auth.ts';
import type { Workspace } from './types/workspace.ts';

export async function fetchUserWorkspaces(
  mode: ApiMode,
  userId: string | undefined,
  user: AuthMeResponse | null,
): Promise<Workspace[]> {
  const isProd = mode === 'prod';

  if (isProd) {
    const localApi = await resolveWorkspaceApi('local', userId);
    const localWorkspaces = await localApi.getWorkspaces();

    let backendWorkspaces: Workspace[] = [];
    const hasBackendWorkspaces = (user?.availableWorkspaces?.length ?? 0) > 0;
    if (hasBackendWorkspaces) {
      try {
        const restApi = await resolveWorkspaceApi('prod', userId);
        backendWorkspaces = await restApi.getWorkspaces();
      } catch {
        /* backend unavailable — user still gets offline workspace */
      }
    }

    return [...localWorkspaces, ...backendWorkspaces];
  }

  const wsApi = await resolveWorkspaceApi(mode, userId);
  return wsApi.getWorkspaces();
}

// ---------------------------------------------------------------------------
// Loaders
// ---------------------------------------------------------------------------

async function authLoader({ request }: LoaderFunctionArgs) {
  const auth = authStateRef.current;
  if (!auth || auth.status === 'loading') return null;

  if (auth.status === 'unauthenticated') {
    const url = new URL(request.url);
    const returnUrl =
      !logoutSignal.current && url.pathname !== '/'
        ? `?returnUrl=${encodeURIComponent(url.pathname)}`
        : '';
    throw redirect(`/login${returnUrl}`);
  }

  if (auth.status === 'membership-required') {
    throw redirect('/membership');
  }

  return { userId: auth.userId, mode: auth.mode, user: auth.user };
}

async function workspaceLoader({ params }: LoaderFunctionArgs) {
  const auth = authStateRef.current;
  if (!auth || auth.status !== 'ready') return null;

  const uid = auth.userId ?? undefined;
  const workspaces = await fetchUserWorkspaces(auth.mode, uid, auth.user);

  const { slug } = params;
  const found = workspaces.find((w) => w.slug === slug);
  if (!found) throw new Response('Not Found', { status: 404 });

  if (auth.userId) {
    try {
      localStorage.setItem(LOCAL_KEYS.lastWorkspace(auth.userId), found.slug);
    } catch {
      /* ignore */
    }
  }

  return { workspace: found, workspaces };
}

async function rootRedirectLoader() {
  const auth = authStateRef.current;
  if (!auth || auth.status !== 'ready') return null;

  const uid = auth.userId ?? undefined;
  const workspaces = await fetchUserWorkspaces(auth.mode, uid, auth.user);

  if (workspaces.length === 0) {
    throw redirect('/create-workspace');
  }

  let lastSlug: string | null = null;
  if (auth.userId) {
    try {
      lastSlug = localStorage.getItem(LOCAL_KEYS.lastWorkspace(auth.userId));
    } catch {
      /* ignore */
    }
  }
  const lastUsed = lastSlug
    ? workspaces.find((w) => w.slug === lastSlug)
    : null;
  const target = lastUsed ?? workspaces[0];
  throw redirect(`/workspaces/${target.slug}/schedule`);
}

// ---------------------------------------------------------------------------
// Route-level wrapper components
// ---------------------------------------------------------------------------

function LoginRoute() {
  const { status } = useAuth();
  const [searchParams] = useSearchParams();

  if (status === 'ready') {
    const returnUrl = searchParams.get('returnUrl');
    const isSafe = (url: string) =>
      url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\');
    const target =
      returnUrl && isSafe(returnUrl) && returnUrl !== '/login'
        ? returnUrl
        : '/';
    return <Navigate to={target} replace />;
  }

  return <LoginPage />;
}

function InvitationPageWrapper() {
  const { code } = useParams();
  return <InvitationPage code={code!} />;
}

// ---------------------------------------------------------------------------
// Error fallback for unexpected errors in the auth layout tree
// ---------------------------------------------------------------------------

function RootErrorPage() {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-surface">
      <div className="flex flex-col items-center gap-4">
        <span className="material-symbols-outlined text-5xl text-error/60">error</span>
        <p className="text-sm font-semibold text-on-surface">Something went wrong</p>
        <Link
          to="/"
          className="text-sm font-medium text-primary hover:text-primary/80 transition-colors"
        >
          Return home
        </Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export const router = createBrowserRouter([
  { path: '/login', element: <LoginRoute /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
  { path: '/invite/:code', element: <InvitationPageWrapper /> },
  { path: '/membership', element: <MembershipPage /> },

  {
    element: <AuthLayout />,
    loader: authLoader,
    errorElement: <RootErrorPage />,
    children: [
      { path: '/create-workspace', element: <CreateWorkspacePage /> },
      {
        path: '/workspaces/:slug',
        element: <WorkspaceLayout />,
        loader: workspaceLoader,
        errorElement: <NotFoundPage />,
        children: [
          { index: true, loader: () => { throw redirect('schedule'); } },
          { path: 'schedule', lazy: () => import('./components/pages/SchedulePage.tsx') },
          { path: 'team', lazy: () => import('./components/pages/TeamPage.tsx') },
          { path: 'insights', lazy: () => import('./components/pages/InsightsPage.tsx') },
          { path: 'archive', lazy: () => import('./components/pages/ArchivePage.tsx') },
          { path: 'settings', lazy: () => import('./components/pages/SettingsPage.tsx') },
        ],
      },
      { index: true, loader: rootRedirectLoader },
    ],
  },

  { path: '*', element: <NotFoundPage /> },
]);
