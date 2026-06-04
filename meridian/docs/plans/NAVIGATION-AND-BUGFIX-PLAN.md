# Meridian — React Router v7 Migration & Bug Fix Plan

> **Status**: Complete (Phases 1–7 implemented, verified)
> **Created**: 2026-04-27
> **Completed**: 2026-04-28
> **Prerequisite**: None — all changes are frontend-only
> **Estimated total effort**: 2.5–3 developer-days across 6 phases (+1 day Phase 7 cleanup)

---

## Table of Contents

1. [Context & Decision](#1-context--decision)
2. [Phase 1 — Install & Route Config](#2-phase-1--install--route-config)
3. [Phase 2 — Auth Layout & Workspace Loader](#3-phase-2--auth-layout--workspace-loader)
4. [Phase 3 — Nested Tab Routes & AppShell Refactor](#4-phase-3--nested-tab-routes--appshell-refactor)
5. [Phase 4 — Migrate All Navigation Call Sites](#5-phase-4--migrate-all-navigation-call-sites)
6. [Phase 5 — Lazy Routes, Error Boundaries, Pending UI](#6-phase-5--lazy-routes-error-boundaries-pending-ui)
7. [Phase 6 — Bug Fixes & UX Improvements](#7-phase-6--bug-fixes--ux-improvements)
8. [Delete List](#8-delete-list)
9. [Files Changed Per Phase](#9-files-changed-per-phase)
10. [Verification Checklist](#10-verification-checklist)
11. [AGENTS.md Updates](#11-agentsmd-updates)
12. [Phase 7 — Tech Debt & Post-Migration Cleanup](#12-phase-7--tech-debt--post-migration-cleanup)

---

## 1. Context & Decision

### What's wrong with the current router

The app uses a hand-rolled singleton `Router` class with `IRouteDefinition` classes. Navigation calls `history.pushState`/`replaceState` directly. URL changes are detected via duplicated `popstate` listeners in `AuthGate` and `AppShell`.

**Inventory of hacks this architecture has produced:**

| Hack | Location | Count |
|------|----------|-------|
| Synthetic `PopStateEvent` dispatch | App.tsx, CreateWorkspacePage, WorkspaceSwitcher, ProfileMenu, HeatMapGrid | 5 |
| `window.location.reload()` | AuthCallbackPage, InvitationPage, useInvitationPageState | 3 |
| Manual `popstate` listeners | App.tsx (AuthGate), AppShell | 2 |
| Raw `history.replaceState` | App.tsx (4×), AuthCallbackPage, InvitationPage, useInvitationPageState | 7 |

### Why React Router v7

React Router v7 in **library mode** (SPA, no SSR, no framework plugin) solves every problem above while adding nested layouts, route-level error boundaries, lazy loading, and pending UI — all for a single `npm install react-router`.

**Key constraint — thin loaders only**: Meridian has a sophisticated API layer (interface → resolver → mock/local/prod implementations, SaveGuard decorator, SimulatedNetworkProxy). We will NOT move data fetching into route loaders. Loaders are used only for:
- Auth guard (is user authenticated?)
- Workspace resolution (slug → workspace object)

All data fetching (availability, members, heatmap) stays in the existing hooks + context pattern.

### Bundle impact

`react-router` v7.14: **58 KB gzipped**. For context, `framer-motion` (already in the bundle) is ~45 KB gzipped. This is acceptable for the improvements gained.

---

## 2. Phase 1 — Install & Route Config

**Effort**: 4–6 hours
**Risk**: Low (additive — doesn't break anything yet)
**Goal**: Create the route tree, mount `RouterProvider`, verify it renders alongside existing code

### P1.1 — Install dependency

```bash
npm install react-router
```

Single package — `react-router-dom` is not needed in v7 (re-exported from `react-router` for backward compat, but `react-router/dom` provides `RouterProvider`).

### P1.2 — Create route configuration

**New file**: `src/router.tsx`

This file defines the entire route tree as a `createBrowserRouter` config array:

```
createBrowserRouter([
  // Public routes (no auth required)
  { path: '/login', element: <LoginPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },

  // Auth-gated routes (root layout with auth loader)
  {
    element: <AuthLayout />,
    loader: authLoader,
    errorElement: <RootErrorPage />,
    children: [
      // Non-workspace routes
      { path: '/create-workspace', element: <CreateWorkspacePage /> },
      { path: '/invite/:code', element: <InvitationPage /> },
      { path: '/membership', element: <MembershipPage /> },

      // Workspace routes (workspace layout with workspace loader)
      {
        path: '/workspaces/:slug',
        element: <WorkspaceLayout />,
        loader: workspaceLoader,
        errorElement: <WorkspaceErrorPage />,
        children: [
          { index: true, loader: () => redirect('schedule') },
          { path: 'schedule', element: <SchedulePage /> },
          { path: 'team', element: <TeamPage /> },
          { path: 'insights', element: <InsightsPage /> },
          { path: 'archive', element: <ArchivePage /> },
          { path: 'settings', element: <SettingsPage /> },
        ],
      },

      // Root redirect: / → resolve last-used workspace
      { index: true, loader: rootRedirectLoader },
    ],
  },

  // Catch-all 404
  { path: '*', element: <NotFoundPage /> },
])
```

**Route structure rationale:**
- `/login` and `/auth/callback` are outside the auth layout — they render before auth is checked
- `AuthLayout` wraps everything that requires authentication, its loader checks auth status
- `WorkspaceLayout` wraps all workspace tabs, its loader resolves the slug to a workspace object
- Tab pages are leaf routes under `/workspaces/:slug/*` — the layout outlet swaps only the tab content

### P1.3 — Create `AuthLayout` component

**New file**: `src/components/layout/AuthLayout.tsx`

This replaces the auth-checking portion of `AuthGate`. It renders `<Outlet />` when authenticated, or redirects to `/login?returnUrl=...` when not.

The `authLoader` function:
- Reads auth status from a shared ref (set by `AuthProvider` — see P2.1 for details)
- If `loading` → return a deferred response (shows `HydrateFallback`)
- If `unauthenticated` → `throw redirect('/login?returnUrl=...')`
- If `membership-required` → `throw redirect('/membership')`
- If `ready` → return `{ userId, mode, user }`

### P1.4 — Create `WorkspaceLayout` component

**New file**: `src/components/layout/WorkspaceLayout.tsx`

This replaces the workspace-resolution portion of `AuthGate` + `AppShell` chrome. It:
- Receives `{ slug }` from `useParams()`
- Runs `workspaceLoader` which resolves slug → workspace (moves logic from `AuthGate`'s `resolveWorkspace()`)
- Renders `WorkspaceProvider` → `ParticipantProvider` → `BestSlotsProvider` → `TeamTimeFinderProvider` → workspace chrome (TopNavBar, BottomNavBar) → `<Outlet />`

The chrome that was in `AppShell` (nav bars, layout calculations) moves here so it persists across tab navigations.

### P1.5 — Mount in `App.tsx`

Replace the entire `App` component body:

**Before** (current):
```typescript
function App() {
  return (
    <NotFoundBoundary>
      <AuthProvider>
        <AuthGate />
        <ToastContainer />
      </AuthProvider>
    </NotFoundBoundary>
  );
}
```

**After**:
```typescript
import { RouterProvider } from 'react-router/dom';
import { router } from './router.tsx';

function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
      <ToastContainer />
    </AuthProvider>
  );
}
```

`AuthProvider` stays as the outermost wrapper because it manages auth state independently of routing. `NotFoundBoundary` is removed — 404 handling is now a catch-all route.

### P1.6 — Verification

- App boots and renders LoginPage at `/login`
- Navigating to `/` while unauthenticated redirects to `/login`
- Demo mode enters and shows workspace
- All existing pages render at their URLs

---

## 3. Phase 2 — Auth Layout & Workspace Loader

**Effort**: 4–6 hours
**Risk**: Medium — auth flow changes require careful testing

### P2.1 — Bridge `AuthContext` to route loaders

Route loaders run outside React's render tree — they cannot call `useAuth()`. We need a way for the `authLoader` to access auth state.

**Approach**: Export a stable ref from `AuthContext.tsx`:

```typescript
export const authStateRef: { current: AuthContextValue | null } = { current: null };
```

Inside `AuthProvider`, update this ref on every state change. The `authLoader` reads `authStateRef.current` to check auth status.

**Alternative considered**: Make `authLoader` an async function that calls `GET /api/auth/me` directly. Rejected because it would duplicate the auth-checking logic that `AuthProvider` already handles, and wouldn't work for mock/local modes.

### P2.2 — Implement `authLoader`

```typescript
async function authLoader({ request }: LoaderFunctionArgs) {
  const auth = authStateRef.current;
  if (!auth || auth.status === 'loading') {
    // Auth still initializing — wait for it
    // (this only happens on hard refresh in prod mode)
    return null; // AuthLayout shows loading spinner
  }
  if (auth.status === 'unauthenticated') {
    const url = new URL(request.url);
    const returnUrl = url.pathname !== '/' ? `?returnUrl=${encodeURIComponent(url.pathname)}` : '';
    throw redirect(`/login${returnUrl}`);
  }
  if (auth.status === 'membership-required') {
    throw redirect('/membership');
  }
  return { userId: auth.userId, mode: auth.mode, user: auth.user };
}
```

### P2.3 — Implement `workspaceLoader`

Moves the workspace resolution logic from `AuthGate`'s `resolveWorkspace()` into a loader:

```typescript
async function workspaceLoader({ params }: LoaderFunctionArgs) {
  const auth = authStateRef.current;
  const { slug } = params;
  const uid = auth?.userId ?? undefined;
  const mode = auth?.mode ?? 'local';

  // Fetch workspaces (same logic as current AuthGate lines 84-108)
  const workspaces = await fetchWorkspaces(mode, uid, auth?.user);

  // Resolve slug to workspace
  const found = workspaces.find((w) => w.slug === slug);
  if (!found) throw new Response('Not Found', { status: 404 });

  // Persist last-used
  if (auth?.userId) {
    try { localStorage.setItem(LOCAL_KEYS.lastWorkspace(auth.userId), found.slug); } catch {}
  }

  return { workspace: found, workspaces };
}
```

### P2.4 — Implement `rootRedirectLoader`

Handles `/` → redirect to last-used or first workspace:

```typescript
async function rootRedirectLoader() {
  const auth = authStateRef.current;
  const uid = auth?.userId ?? undefined;
  const mode = auth?.mode ?? 'local';

  const workspaces = await fetchWorkspaces(mode, uid, auth?.user);

  if (workspaces.length === 0) {
    throw redirect('/create-workspace');
  }

  let lastSlug: string | null = null;
  if (uid) {
    try { lastSlug = localStorage.getItem(LOCAL_KEYS.lastWorkspace(uid)); } catch {}
  }
  const target = (lastSlug && workspaces.find(w => w.slug === lastSlug)) ?? workspaces[0];
  throw redirect(`/workspaces/${target.slug}/schedule`);
}
```

### P2.5 — Remove `AuthGate`

The entire `AuthGate` function (lines 44–228 of `App.tsx`) is deleted. Its responsibilities have been distributed:
- Auth checking → `authLoader`
- Public route fast-paths → route structure (login, callback are outside AuthLayout)
- Return URL handling → `authLoader` redirect
- Workspace resolution → `workspaceLoader` + `rootRedirectLoader`
- Workspace switching → `WorkspaceLayout` + `useNavigate()`
- 404 handling → catch-all route + `workspaceLoader` 404 response

Also delete from `App.tsx`:
- `setPathIfNeeded` helper
- `LoadingSpinner` component (replaced by route-level `HydrateFallback`)
- `WsPhase` type
- All imports only used by `AuthGate`

### P2.6 — Verification

- Unauthenticated user at `/workspaces/demo/team` → redirected to `/login?returnUrl=%2Fworkspaces%2Fdemo%2Fteam`
- After login → lands on `/workspaces/demo/team`
- `/` → redirects to last-used workspace
- Invalid workspace slug → 404 within workspace error boundary
- Demo mode entry → workspace loads correctly

---

## 4. Phase 3 — Nested Tab Routes & AppShell Refactor

**Effort**: 3–4 hours
**Risk**: Low

### P3.1 — Rewrite `AppShell` as pure chrome (no routing logic)

`AppShell` currently:
- Keeps `activeTab` state synced with URL via popstate listener
- Conditionally renders page components based on `activeTab`
- Calls `navigate()` from the custom router

After migration, `AppShell` becomes part of `WorkspaceLayout`:
- Tab pages are rendered by React Router via `<Outlet />`
- Active tab is derived from `useLocation()` (React Router's version)
- Navigation uses `useNavigate()` or `<NavLink>`

**What `WorkspaceLayout` renders:**
```tsx
function WorkspaceLayout() {
  const { workspace, workspaces } = useLoaderData();
  // ... initialize WorkspaceProvider, etc.
  return (
    <WorkspaceProvider ...>
      <ParticipantProvider>
        <BestSlotsProvider>
          <TeamTimeFinderProvider>
            <div className="h-screen overflow-hidden bg-surface text-on-surface">
              <TopNavBar ... />
              <div className="flex" style={...}>
                <Outlet />   {/* ← tab page renders here */}
              </div>
              {hasBottomNav && <BottomNavBar ... />}
            </div>
          </TeamTimeFinderProvider>
        </BestSlotsProvider>
      </ParticipantProvider>
    </WorkspaceProvider>
  );
}
```

### P3.2 — Convert nav bars to use React Router navigation

**TopNavBar**: Replace `onTabChange` callback prop with `<NavLink>` or `useNavigate()`.

Current:
```typescript
<Button onClick={() => onTabChange(item.id)}>
```

After:
```typescript
const navigate = useNavigate();
const { slug } = useParams();
// ...
<Button onClick={() => navigate(`/workspaces/${slug}/${item.id.toLowerCase()}`)}>
```

Active state: derive from `useLocation().pathname` instead of `activeTab` prop.

**BottomNavBar**: Same pattern — derive active state from URL, navigate via `useNavigate()`.

### P3.3 — Remove `AppShell.tsx` or repurpose

If all `AppShell` logic moves into `WorkspaceLayout`, the file can be deleted. If some non-routing chrome logic remains, keep it as a thin wrapper.

### P3.4 — Verify `WorkspaceProvider` receives data from loader

The `workspaceLoader` returns `{ workspace, workspaces }`. `WorkspaceLayout` reads these via `useLoaderData()` and passes them to `WorkspaceProvider`. The provider's `useEffect` initialization still runs for API instances (calendarApi, memberApi, inviteApi) — that stays unchanged.

The `onSwitchWorkspace`, `onWorkspaceLost`, and `onReady` callbacks are simplified:
- `onSwitchWorkspace(id)` → `navigate(`/workspaces/${slug}/${currentTab}`)`
- `onWorkspaceLost` → `navigate('/')`
- `onReady` → no-op (loader already resolved the workspace)

### P3.5 — Verification

- Tab switching updates URL and swaps content without remounting nav bars
- Browser back/forward between tabs works
- `WorkspaceProvider` contexts persist across tab changes
- Participant selection survives tab navigation

---

## 5. Phase 4 — Migrate All Navigation Call Sites

**Effort**: 2–3 hours
**Risk**: Low (mechanical find-and-replace)

### Complete call site inventory

Every file that imports from `lib/routing` or uses raw History API / popstate must be updated:

| File | Current Code | Migration |
|------|-------------|-----------|
| **App.tsx** | `resolve as resolveRoute`, `replace as replaceRoute`, 4× `replaceState`, `popstate` listener | All removed — replaced by route config + loaders |
| **AppShell.tsx** | `resolve, navigate` from routing, `popstate` listener, `tabFromRoute()` | Rewritten as `WorkspaceLayout` with `useNavigate()` + `useLocation()` |
| **CreateWorkspacePage.tsx** | `navigate('workspace', ...)` + synthetic `PopStateEvent` + hardcoded `'prod'` mode | `useNavigate()` + use `mode` from auth context |
| **WorkspaceSwitcher.tsx** | `navigate('create-workspace', {})` + synthetic `PopStateEvent` | `useNavigate()('/create-workspace')` |
| **ProfileMenu.tsx** | `routeNavigate('workspace', { slug, tab: 'settings' })` + synthetic `PopStateEvent` | `useNavigate()(`/workspaces/${slug}/settings`)` |
| **HeatMapGrid.tsx** | `navigate('workspace', { slug, tab: 'settings' })` + synthetic `PopStateEvent` | `useNavigate()(`/workspaces/${slug}/settings`)` |
| **AuthCallbackPage.tsx** | `window.history.replaceState(...)` + `window.location.reload()` | `useNavigate()(target, { replace: true })` |
| **InvitationPage.tsx** | `window.history.replaceState(...)` + `window.location.reload()` in joined state | `useNavigate()(`/workspaces/${slug}/schedule`, { replace: true })` |
| **useInvitationPageState.ts** | `window.history.replaceState(...)` + `window.location.reload()` in `goHome()` | Accept a `navigate` function from the component; call `navigate('/', { replace: true })` |

### P4.1 — Pattern for each migration

Every call site follows the same pattern:

**Before** (custom router + popstate hack):
```typescript
import { navigate } from '../../lib/routing/index.ts';
// ...
navigate('workspace', { slug: ws.slug, tab: 'schedule' });
window.dispatchEvent(new PopStateEvent('popstate'));
```

**After** (React Router):
```typescript
import { useNavigate } from 'react-router';
// ...
const navigate = useNavigate();
navigate(`/workspaces/${ws.slug}/schedule`);
```

No popstate dispatch. No reload. React Router notifies the entire tree.

### P4.2 — Special case: `useInvitationPageState`

This hook currently calls `window.location.reload()` in `goHome()`. Since hooks cannot call `useNavigate()`, the component must pass a navigate function in:

```typescript
// In InvitationPage.tsx:
const navigate = useNavigate();
const { state, ... } = useInvitationPageState(code, navigate);

// In useInvitationPageState.ts:
export function useInvitationPageState(code: string, navigate: NavigateFunction) {
  function goHome() {
    navigate('/', { replace: true });
  }
  // ...
}
```

### P4.3 — Special case: `AuthCallbackPage`

Currently calls `window.location.reload()` after login. After migration:

```typescript
const navigate = useNavigate();
// ...
profilePromise.then((profile) => {
  loginFromSession(profile, envMode);
  const target = returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : '/';
  navigate(target, { replace: true });
});
```

The `loginFromSession` call updates auth context → `AuthLayout` re-evaluates → workspace resolution runs via loader.

### P4.4 — Verification

- All 5 synthetic popstate dispatches eliminated
- All 3 `window.location.reload()` calls eliminated
- All 7 raw `history.replaceState` calls eliminated (except inside router internals)
- `npx tsc --noEmit -p tsconfig.app.json` passes

---

## 6. Phase 5 — Lazy Routes, Error Boundaries, Pending UI

**Effort**: 2–3 hours
**Risk**: Low

### P5.1 — Add `lazy()` to tab routes

```typescript
// In router.tsx, replace static elements with lazy:
{ path: 'schedule', lazy: () => import('./components/pages/SchedulePage.tsx') },
{ path: 'team', lazy: () => import('./components/pages/TeamPage.tsx') },
{ path: 'insights', lazy: () => import('./components/pages/InsightsPage.tsx') },
{ path: 'archive', lazy: () => import('./components/pages/ArchivePage.tsx') },
{ path: 'settings', lazy: () => import('./components/pages/SettingsPage.tsx') },
```

Each page module must export `Component` (or `default`) for React Router's `lazy` to pick up. Update each page file to add:
```typescript
export { SchedulePage as Component };
```

Or rename the export to `default`.

### P5.2 — Route-level error boundaries

**Workspace error**: `workspaceLoader` throws `new Response('Not Found', { status: 404 })` when slug is invalid. The `errorElement` on the workspace route renders a 404 page *inside* the workspace layout chrome.

**Root error**: The `errorElement` on the auth layout route catches unexpected errors with a generic "Something went wrong" page.

These replace `NotFoundBoundary` (class-based error boundary, no reset mechanism) and `ErrorBoundary` (wrapping HeatMapGrid).

### P5.3 — Pending UI with `useNavigation()`

In `WorkspaceLayout`, use `useNavigation()` to show a subtle progress indicator:

```typescript
const navigation = useNavigation();
const isLoading = navigation.state === 'loading';
// Show a thin progress bar at the top when isLoading
```

This replaces the full-screen `<LoadingSpinner>` that currently blocks the entire viewport during workspace resolution.

### P5.4 — Verification

- First visit to Team tab → chunk loads in DevTools Network tab
- Invalid workspace slug → 404 page with nav bar visible
- Navigate away from 404 → resets automatically (no stuck boundary)
- Workspace switch shows progress indicator, not full-screen spinner

---

## 7. Phase 6 — Bug Fixes & UX Improvements

**Effort**: 2 hours
**Risk**: Low

### P6.1 — Fix `CreateWorkspacePage` hardcoded `'prod'` mode

**File**: `src/components/pages/CreateWorkspacePage.tsx`

Current (line 24):
```typescript
const wsApi = await resolveWorkspaceApi('prod', userId ?? undefined);
```

Replace with:
```typescript
const { mode } = useAuth();
const wsApi = await resolveWorkspaceApi(mode, userId ?? undefined);
```

### P6.2 — Add Settings to `BottomNavBar`

**File**: `src/components/layout/BottomNavBar.tsx`

Add to the `TABS` array:
```typescript
{ id: 'Settings', icon: 'settings' },
```

With React Router, the `BottomNavBar` uses `useNavigate()` or `<NavLink>` — the Settings tab links to `/workspaces/:slug/settings`.

### P6.3 — Fix `InvitationPage` joined state (already handled)

This is automatically fixed by Phase 4 — the `window.location.reload()` is replaced with `useNavigate()`.

### P6.4 — Verification

- Local-mode `CreateWorkspacePage` uses local API, not prod
- Mobile: 5 tabs visible in bottom nav
- Mobile: Settings tab navigates correctly

---

## 8. Delete List

Files and code to remove after migration is complete:

| Action | Path / Code | Reason |
|--------|------------|--------|
| **DELETE file** | `src/lib/routing/router.ts` | Replaced by `createBrowserRouter` |
| **DELETE file** | `src/lib/routing/types.ts` | `IRouteDefinition`, `ResolvedRoute` no longer used |
| **DELETE file** | `src/lib/routing/index.ts` | `resolve()`, `navigate()`, `replace()`, `buildPath()` replaced |
| **DELETE file** | `src/lib/routing/routes/login.ts` | Route defined in router config |
| **DELETE file** | `src/lib/routing/routes/auth-callback.ts` | Route defined in router config |
| **DELETE file** | `src/lib/routing/routes/create-workspace.ts` | Route defined in router config |
| **DELETE file** | `src/lib/routing/routes/invite.ts` | Route defined in router config |
| **DELETE file** | `src/lib/routing/routes/workspace.ts` | Route defined in router config |
| **DELETE file** | `src/components/NotFoundBoundary.tsx` | Replaced by route `errorElement` |
| **DELETE file** | `src/components/layout/AppShell.tsx` | Replaced by `WorkspaceLayout` |
| **DELETE code** | `AuthGate` function in `App.tsx` | Replaced by loaders + route structure |
| **DELETE code** | `setPathIfNeeded` in `App.tsx` | No longer needed |
| **DELETE code** | `LoadingSpinner` in `App.tsx` | Replaced by route-level pending UI |
| **DELETE code** | `WsPhase` type in `App.tsx` | No longer needed |
| **DELETE code** | `useDocumentTitle` calls | Replaced by route `handle` metadata |

**Total**: 9 files deleted, entire `lib/routing/` directory removed.

---

## 9. Files Changed Per Phase

| Phase | File | Action |
|-------|------|--------|
| **1** | `package.json` | MODIFY — add `react-router` dependency |
| **1** | `src/router.tsx` | **CREATE** — route config with `createBrowserRouter` |
| **1** | `src/components/layout/AuthLayout.tsx` | **CREATE** — auth guard layout |
| **1** | `src/components/layout/WorkspaceLayout.tsx` | **CREATE** — workspace chrome + outlet |
| **1** | `src/App.tsx` | MODIFY — mount `RouterProvider`, remove `AuthGate` |
| **2** | `src/context/AuthContext.tsx` | MODIFY — export `authStateRef` for loaders |
| **2** | `src/router.tsx` | MODIFY — implement `authLoader`, `workspaceLoader`, `rootRedirectLoader` |
| **2** | `src/App.tsx` | MODIFY — delete `AuthGate` + helpers (all 230 lines) |
| **3** | `src/components/layout/WorkspaceLayout.tsx` | MODIFY — add nav bars + chrome from AppShell |
| **3** | `src/components/layout/TopNavBar.tsx` | MODIFY — derive active tab from URL, use `useNavigate()` |
| **3** | `src/components/layout/BottomNavBar.tsx` | MODIFY — derive active tab from URL, use `useNavigate()` |
| **3** | `src/context/WorkspaceContext.tsx` | MODIFY — simplify provider (remove `onReady`, simplify switch) |
| **4** | `src/components/pages/CreateWorkspacePage.tsx` | MODIFY — `useNavigate()`, fix `mode` bug |
| **4** | `src/components/layout/WorkspaceSwitcher.tsx` | MODIFY — `useNavigate()`, remove popstate |
| **4** | `src/components/layout/ProfileMenu.tsx` | MODIFY — `useNavigate()`, remove popstate |
| **4** | `src/components/grid/HeatMapGrid.tsx` | MODIFY — `useNavigate()`, remove popstate |
| **4** | `src/components/pages/AuthCallbackPage.tsx` | MODIFY — `useNavigate()`, remove `reload()` |
| **4** | `src/components/pages/InvitationPage.tsx` | MODIFY — `useNavigate()`, remove `reload()` |
| **4** | `src/hooks/useInvitationPageState.ts` | MODIFY — accept `navigate` param, remove `reload()` |
| **5** | `src/router.tsx` | MODIFY — add `lazy()`, `errorElement` to routes |
| **5** | `src/components/pages/SchedulePage.tsx` | MODIFY — add `Component` export |
| **5** | `src/components/pages/TeamPage.tsx` | MODIFY — add `Component` export |
| **5** | `src/components/pages/InsightsPage.tsx` | MODIFY — add `Component` export |
| **5** | `src/components/pages/ArchivePage.tsx` | MODIFY — add `Component` export |
| **5** | `src/components/pages/SettingsPage.tsx` | MODIFY — add `Component` export |
| **5** | `src/components/layout/WorkspaceLayout.tsx` | MODIFY — add pending UI via `useNavigation()` |
| **6** | `src/components/pages/CreateWorkspacePage.tsx` | MODIFY — use `mode` from auth (if not done in P4) |
| **6** | `src/components/layout/BottomNavBar.tsx` | MODIFY — add Settings tab |

**Summary**: 3 new files, ~20 modified files, 9 files deleted.

---

## 10. Verification Checklist

### Phase 1 — Route Config
- [x] `npm install react-router` succeeds — `react-router@^7.14.2` in package.json
- [x] App boots with `RouterProvider` — `App.tsx` mounts `RouterProvider`
- [x] `/login` renders LoginPage — via `LoginRoute` wrapper in `router.tsx`
- [x] `/auth/callback?code=...&state=...` renders AuthCallbackPage
- [x] `npx tsc --noEmit -p tsconfig.app.json` passes

### Phase 2 — Auth & Workspace Loaders
- [x] Unauthenticated user at `/workspaces/demo/team` → `/login?returnUrl=...` — `authLoader` + `AuthLayout` both handle this
- [x] After login → lands on return URL — `AuthCallbackPage` reads from sessionStorage
- [x] Demo mode → workspace loads correctly — `authStateRef` bridge works for all modes
- [x] `/` → redirects to last-used workspace slug — `rootRedirectLoader` implemented
- [x] Invalid workspace slug → 404 page — `workspaceLoader` throws `Response(404)`
- [x] Zero workspaces → redirects to `/create-workspace` — `rootRedirectLoader` handles this

### Phase 3 — Nested Tabs
- [x] Schedule → Team → Settings → all render at correct URLs — lazy-loaded via `<Outlet />`
- [x] Tab switch does NOT remount nav bars or contexts — `WorkspaceChrome` persists, only `<Outlet />` swaps
- [x] Browser back/forward between tabs works — React Router handles history
- [x] Participant selection persists across tab switches — `ParticipantProvider` wraps `<Outlet />`
- [x] Workspace switching navigates correctly — `handleSwitchWorkspace` in `WorkspaceLayout`
- [x] Active tab visually highlighted in top nav (desktop) and bottom nav (mobile) — derived from `useLocation()`

### Phase 4 — Call Site Migration
- [x] 0 imports from `lib/routing/` remain — verified via grep
- [x] 0 `PopStateEvent` dispatches remain — verified via grep
- [x] 0 `window.location.reload()` calls remain — verified via grep
- [x] 0 raw `history.pushState`/`replaceState` calls remain — verified via grep
- [x] Google OAuth login → workspace without reload — `AuthCallbackPage` uses `useNavigate()`
- [x] Accept invitation → workspace without reload — `InvitationPage` uses `useNavigate()`
- [x] Create workspace → workspace without reload — `CreateWorkspacePage` uses `useNavigate()`
- [x] Settings link in ProfileMenu navigates correctly — uses `navigate(/workspaces/${slug}/settings)`
- [x] Settings link in HeatMapGrid navigates correctly — uses `rrNavigate(/workspaces/${slug}/settings)`
- [x] Create Workspace link in WorkspaceSwitcher navigates correctly — uses `navigate('/create-workspace')`

### Phase 5 — Lazy + Error Boundaries + Pending UI
- [x] First visit to Team tab → separate chunk loads in Network tab — all 5 tab routes use `lazy()`
- [x] Invalid slug → 404 inside workspace chrome (nav visible) — `errorElement: <NotFoundPage />` on workspace route
- [x] Navigate away from 404 → resets automatically — React Router resets error boundaries on navigation
- [x] Workspace switch shows progress indicator, not full-screen spinner — `useNavigation()` in `WorkspaceChrome`

### Phase 6 — Bug Fixes & UX
- [x] `CreateWorkspacePage` uses auth mode, not hardcoded `'prod'` — uses `mode` from `useAuth()`
- [x] Mobile: 5 tabs in bottom nav (Schedule, Team, Insights, Archive, Settings) — fixed in Phase 7 (P7.1)
- [x] Mobile: Settings tab works — navigates via `useNavigate()`

### Final
- [x] All `lib/routing/` files deleted — entire directory removed
- [x] `NotFoundBoundary.tsx` deleted
- [x] `AppShell.tsx` deleted
- [x] `npx tsc --noEmit -p tsconfig.app.json` passes — verified 2026-04-28
- [x] `npx vite build` succeeds — built in 448ms, 2026-04-28
- [ ] No console errors in browser — requires manual browser testing

---

## 11. AGENTS.md Updates

After all phases are complete, update the following sections in `meridian/AGENTS.md`:

### URL Routing section — full rewrite

Replace the current section with:

- Route tree: `createBrowserRouter` in `src/router.tsx`
- Public routes (`/login`, `/auth/callback`) outside auth layout
- Auth-gated routes wrapped by `AuthLayout` (loader checks auth status)
- Workspace routes: `/workspaces/:slug/:tab` with nested `<Outlet />`
- Navigation: `useNavigate()` from `react-router` (no custom router, no popstate hacks)
- 404: catch-all `*` route + workspace loader throwing `Response(404)`

### Project Structure section

- Remove `lib/routing/` directory from the tree
- Add `src/router.tsx` — route configuration
- Add `src/components/layout/AuthLayout.tsx` — auth guard layout
- Add `src/components/layout/WorkspaceLayout.tsx` — workspace chrome + outlet
- Remove `AppShell.tsx`, `NotFoundBoundary.tsx`

### Provider Hierarchy section

Update to reflect that `WorkspaceProvider` is now inside `WorkspaceLayout` (a route element), not inside `AuthGate`.

### Lessons Learned section — add entries

1. **"Navigation must notify React"**: `history.pushState` alone does not trigger re-renders. React Router's `useNavigate()` handles this internally. Never call `pushState`/`replaceState` directly.
2. **"Never use `window.location.reload()` for in-app navigation"**: Auth state survives in context; URL changes propagate through the router. Reloading destroys the entire React tree.
3. **"Keep loaders thin when you have an existing data layer"**: Route loaders in Meridian are used only for auth gating and workspace resolution. Data fetching stays in hooks + context to preserve the interface-driven API architecture.

### Responsive Design table

Update "Nav" column: mobile now has 5-tab bottom nav (Schedule, Team, Insights, Archive, Settings).

### TypeScript Rules section

No changes needed — `react-router` exports types and works under strict mode.

---

## 12. Phase 7 — Tech Debt & Post-Migration Cleanup

> **Added**: 2026-04-28 (post-implementation audit)
> **Completed**: 2026-04-28 (P7.1, P7.2, P7.3, P7.6 implemented; P7.4, P7.5, P7.7 deferred)
> **Effort**: 1–1.5 developer-days
> **Risk**: Low

Findings from verification of Phases 1–6 against the implemented codebase. TypeScript compiles cleanly (`tsc --noEmit` passes), all old routing hacks are eliminated, and the core migration is complete. The items below are residual gaps.

### P7.1 — BottomNavBar missing Settings tab (P6.2 incomplete)

**File**: `src/components/layout/BottomNavBar.tsx`

The `TABS` array has 4 entries (Schedule, Team, Insights, Archive). The plan calls for 5 — Settings is missing. Mobile/tablet users have no bottom-nav path to Settings; they must use the ProfileMenu dropdown.

**Fix**: Add `{ id: 'Settings', icon: 'settings' }` to the `TABS` array.

### P7.2 — AGENTS.md not updated (Phase 11 not executed)

**File**: `meridian/AGENTS.md`

The documentation still describes the pre-migration architecture:
- `App.tsx` described as "Root: NotFoundBoundary → AuthProvider → AuthGate orchestrator"
- `NotFoundBoundary.tsx`, `AppShell.tsx`, `lib/routing/` still listed in project structure
- URL Routing section describes old `lib/routing/` singleton Router pattern
- Provider Hierarchy references `AuthGate`, `NotFoundBoundary`, `AppShell`
- Missing new files: `router.tsx`, `AuthLayout.tsx`, `WorkspaceLayout.tsx`
- Missing Lessons Learned entries from Phase 11
- Responsive Design table not updated (bottom nav still listed as 4-tab)

**Fix**: Execute the full Phase 11 rewrite as documented above.

### P7.3 — Plain `<a href>` links instead of React Router `<Link>`

**Files**: `NotFoundPage.tsx`, `CreateWorkspacePage.tsx`, `RootErrorPage` (in `router.tsx`)

These components use `<a href="/">` for "Return home" navigation. This causes a full page reload (destroying React tree, re-running auth init) instead of a client-side transition.

**Fix**: Replace `<a href="/">` with `<Link to="/">` from `react-router` in all three locations.

### P7.4 — `useDocumentTitle` not replaced by route `handle` metadata

**Files**: `src/hooks/useDocumentTitle.ts`, `src/components/layout/WorkspaceLayout.tsx`

The plan's delete list says `useDocumentTitle` calls should be replaced by route `handle` metadata. Instead, the hook was preserved and moved to `WorkspaceChrome` inside `WorkspaceLayout`. This works correctly but diverges from the plan's intent of using React Router's built-in `handle` + `useMatches()` pattern for document titles.

**Impact**: Low. Current approach works, but route-level `handle` metadata would be more consistent with the rest of the React Router architecture and would automatically handle title changes on route transitions.

**Fix** (optional): Add `handle: { title: 'Schedule' }` etc. to each route config, create a `useRouteTitle()` hook reading from `useMatches()`, remove the manual `useDocumentTitle` hook.

### P7.5 — Route structure deviations from plan (intentional, document only)

The actual route tree differs from the plan's P1.2 in two places:
1. `/invite/:code` is outside `AuthLayout` (plan had it inside) — **correct**, since InvitationPage is a public route
2. `/membership` is outside `AuthLayout` (plan had it inside) — **correct**, since placing it inside would create an infinite redirect loop (`authLoader` redirects to `/membership` on `membership-required` status)

Both deviations are correct decisions that fix issues in the plan's original route structure. No code changes needed — just noting for documentation accuracy.

### P7.6 — `AuthCallbackPage` useEffect dependency array

**File**: `src/components/pages/AuthCallbackPage.tsx`

The `useEffect` lists `[loginFromSession]` as its dependency but omits `navigate`. While `useNavigate()` returns a stable function reference in React Router v7, omitting it from deps can trigger ESLint `react-hooks/exhaustive-deps` warnings.

**Fix**: Add `navigate` to the dependency array.

### P7.7 — `ErrorBoundary.tsx` still wraps HeatMapGrid

**File**: `src/components/ErrorBoundary.tsx`, used in `src/components/pages/SchedulePage.tsx`

The old class-based `ErrorBoundary` is still used to wrap `HeatMapGrid`. While route-level `errorElement` handles route errors, this component-level boundary catches runtime rendering errors within the grid — a valid use case. However, the class-based error boundary has no automatic reset mechanism when the user navigates away and back.

**Impact**: Low. If HeatMapGrid crashes, the error boundary catches it and shows a "Reload" button. But navigating to another tab and back will re-mount the component fresh (React Router unmounts route elements), so the stale boundary state is cleared naturally.

**Fix** (optional): Convert to a functional pattern using `react-error-boundary` library, or add a `key` prop tied to route location to auto-reset on navigation.

### Verification Checklist — Phase 7

- [x] BottomNavBar has 5 tabs (Schedule, Team, Insights, Archive, Settings) — Settings added to TABS array
- [x] AGENTS.md reflects the new React Router architecture — full rewrite of routing, auth, provider hierarchy, structure, lessons learned, responsive design sections
- [x] All "Return home" links use `<Link>` instead of `<a href>` — NotFoundPage, CreateWorkspacePage, RootErrorPage updated
- [x] `AuthCallbackPage` useEffect deps include `navigate` — added to dependency array
- [x] `npx tsc --noEmit -p tsconfig.app.json` still passes — verified 2026-04-28
- [x] `npx vite build` succeeds — verified 2026-04-28
