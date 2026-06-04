# Meridian — Team Availability Scheduler

## Purpose

Meridian is a single-page React application for declaring and visualizing team availability across time zones. Users place time blocks on a weekly grid to mark when they are free, see where teammates overlap via individual availability strips, and get "Best Slot" suggestions for optimal shared free time. A "Team Best Time" discovery tool finds the best collaboration windows across selected team members. Scheduled meetings render as visual overlays on top of availability. Each time slot stores its timezone; the grid converts all entries to the viewer's configured timezone for display. The app supports authentication, multi-workspace management, team administration, `.meridian` file export/import for offline sharing, and targets desktop, tablet, and mobile browsers.

---

## Product Intent

Any user has two core goals:

1. **"My Best Slots"** — Mark own availability and find when the selected teammates are also free.
2. **"Team Best Time"** — Discover when the selected members are all (or mostly) free. A read-only discovery tool. Clicking a suggested zone opens a scheduling modal.

### Availability Model

**A block on the grid means "I am available."** The absence of a block means the person is **not available**. The app does not reveal why someone is unavailable — only when they explicitly declared themselves free.

### Three-Layer Model

```
Layer 1 — Recurring availability (weekly template, shows every week)
Layer 2 — Single-occurrence availability (date-specific, independent entry)
Layer 3 — Unavailability (meetings + deleted-occurrences, always on top)
```

All three layers are **independent entries with no references between them**. The UI stacks them visually:
- Recurring and once-off availability entries render as interactive blocks
- Unavailability renders as a visual overlay on top, splitting availability blocks visually without modifying them

### UnavailableSlot Types

Each `UnavailableSlot` has a required `slotType` discriminator:

| `slotType` | Source | Visual | Behavior |
|------------|--------|--------|----------|
| `'meeting'` | `ScheduleMeetingModal` | Amber overlay with title, participant count, delete button | Rendered by `UnavailableOverlay`; deletable |
| `'deleted-occurrence'` | "Delete this occurrence" on a recurring entry | Invisible (no overlay) | Only affects `AuthorEntry` segment computation |

Both types subtract from availability visually (via `AuthorEntry` segments) and mark author as conflicting in Team Best Time.

### Author Concept

"Author" means the current logged-in user. Author blocks have `type: 'author'`. These are the only blocks the user can create, edit, move, resize, and delete. Labels are private notes — other team members see only time ranges.

---

## Tech Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Runtime | React | 19 |
| Language | TypeScript | 6 (strict) |
| Build | Vite | 8 |
| Routing | react-router | 7 (library mode, SPA) |
| Styling | Tailwind CSS | 4 (CSS-first config via `@theme`) |
| Animation | framer-motion | 12 |
| Utilities | clsx, tailwind-merge, class-variance-authority | latest |
| Fonts | @fontsource/manrope (headlines), @fontsource/inter (body) | 5.x |

---

## Project Structure

```
meridian/src/
├── App.tsx                    # Root: AuthProvider → RouterProvider + ToastContainer
├── router.tsx                 # Route tree (createBrowserRouter), loaders (auth, workspace, rootRedirect)
├── main.tsx                   # Entry point
├── index.css                  # Tailwind v4 theme tokens (colors, meeting palette, z-index scale, layout heights), utility classes, custom animations
├── types/                     # Shared TypeScript interfaces
│   ├── auth.ts                # ApiMode, AuthStatus, AuthMeResponse (id, email, displayName, avatarUrl, timezone, plan, tenantId, availableWorkspaces), WorkspaceSummary (with slug, status)
│   ├── calendar.ts            # Availability, TimeSlot, HeatCell, UnavailableSlot, AuthorConflictTier, MinuteRange, DAYS_MUTABLE
│   ├── invitation.ts          # Invitation, InvitationStatus, WorkspaceInvitationInfo, AcceptResult
│   ├── member.ts              # TeamMember (derived read model), re-exports WorkspaceRole/MembershipStatus
│   ├── membership.ts          # Membership, WorkspaceRole, MembershipStatus (stored entity)
│   ├── subscription.ts        # Subscription (plan, status, expiry dates)
│   ├── tenant.ts              # Tenant (id, name, plan)
│   ├── user.ts                # User (profile + subscription, stored entity)
│   └── workspace.ts           # Workspace (API return with mode + memberCount), WorkspaceRecord (stored)
├── lib/                       # Pure utility functions (no React)
│   ├── grid-config.ts         # SLOT_HEIGHT, SLOT_MINUTES, DAY_START/END, DAY_END_MINUTE, GRID_GUTTER_PX, ALLOWED_BLOCK_COLORS, resolveBlockColor
│   ├── time-utils.ts          # minutesToTime, minutesToPx, pxToMinutes, snapToGrid, getSlotRanges, getHourLabels, getWeekDates, formatDayDate, dayToISODate, isoDateToDay, getUtcOffsetShort, getFriendlyTzName
│   ├── position-utils.ts      # calculateSlotPosition (clamped to DAY_END_MINUTE), clampSlot, dayIndexToDay
│   ├── pointer-utils.ts       # pointerToGridCoords
│   ├── tz-convert.ts          # Timezone conversion: convertSlot, convertAvailabilityList, toViewerCoordAvailability, getOffsetDelta
│   ├── meridian-file.ts       # .meridian file build/parse/download (export/import format)
│   ├── slot-math.ts           # slotsOverlap, minuteRangesOverlap (shared primitives)
│   ├── best-slots.ts          # computeBestSlots, computeHottestSlots
│   ├── team-time.ts           # computeTeamTimeSlots, computeAuthorConflictStatus
│   ├── density.ts             # computeGlobalDensity
│   ├── overlap-utils.ts       # Re-export barrel for slot-math, best-slots, team-time, density
│   ├── effective-availability.ts # computeEffectiveAvailability — merges recurring + once entries
│   ├── member-strip-layout.ts # buildPerDayIndices, computeStripLayout (pure layout math)
│   ├── text-selection.ts      # preventTextSelection, restoreTextSelection (DOM helpers)
│   ├── segments.ts            # computeSegments — subtracts UnavailableSlots for visual splitting
│   ├── invite-link.ts         # Invite code encode/decode with mode prefix, HMAC signature, buildInviteUrl
│   ├── slug.ts                # toSlug — URL-safe slug generator
│   ├── storage-keys.ts        # localStorage key constants + LOCAL_KEYS factories (auth token: 'meridian:auth-token')
│   ├── app-meta.ts            # APP_NAME, SITE_URL, TAGLINE, AUTHOR_NAME, LINKEDIN_URL, LEGAL_PAGES
│   └── utils.ts               # cn() (clsx + tailwind-merge), getInitials()
├── services/
│   ├── auth.ts                # Token helpers: getAuthToken, setAuthToken, clearAuthToken
│   └── api/                   # API layer (interface-driven)
│       ├── resolve.ts         # resolveMode(), createHttpClient(), global error handler
│       ├── http.ts            # HttpClient class with onError callback
│       ├── shared/types.ts    # Legacy stub (TenantData/WorkspaceData/MemberEntry removed)
│       ├── shared/mutations.ts # buildMembership, recordInvitationAccept — helpers for accept flows
│       ├── shared/validation.ts # assertAdmin, validateInvitationFromStore, InviteAcceptError
│       ├── local/             # localStorage layer
│       │   ├── storage.ts     # readJSON/writeJSON, ensureSchemaVersion, LRU eviction
│       │   └── local-store.ts # LocalStore class — localStorage-backed, same interface as MockStore
│       ├── mock/              # In-memory mock data layer + latency simulation
│       │   ├── mock-store.ts  # MockStore — flat Map collections mirroring DynamoDB tables + derived join helpers
│       │   ├── seed/          # Isolated seed data (one file per entity)
│       │   │   ├── users.ts       # SEED_USERS: User[] (deduplicated across workspaces)
│       │   │   ├── tenants.ts     # SEED_TENANTS: Tenant[]
│       │   │   ├── workspaces.ts  # SEED_WORKSPACES: WorkspaceRecord[]
│       │   │   ├── memberships.ts # SEED_MEMBERSHIPS: Membership[] (flat user-workspace pairs)
│       │   │   ├── availability.ts # SEED_AVAILABILITY: Availability[] (generated per-membership)
│       │   │   └── invitations.ts # SEED_INVITATIONS: Invitation[] (no denormalized names)
│       │   ├── availability-generator.ts   # Seeded pseudo-random availability generator
│       │   ├── delay.ts       # Internal helpers (randomBetween) used by SimulatedNetworkProxy
│       │   ├── latency-policy.ts           # LatencyPolicy type + resolveLatencyPolicy() (reads VITE_MOCK_LATENCY)
│       │   └── SimulatedNetworkProxy.ts    # Generic decorator: simulates network latency, honors AbortSignal
│       ├── auth/mock-data.ts  # MOCK_USER, DEMO_USER (built from MockStore via buildUserResponse)
│       ├── calendar/          # ICalendarApi + mock/local/rest implementations
│       │   ├── SaveGuardCalendarApi.ts # Decorator: debounce, abort, poll suppression for rapid mutations
│       │   ├── utils.ts       # buildHeatMap with timezone conversion via convertSlot
│       │   └── import.ts      # applyImport — processes .meridian file into MockStore/LocalStore
│       ├── member/            # IMemberApi + mock/local/rest implementations
│       ├── workspace/         # IWorkspaceApi + mock/local/rest implementations
│       └── invite/            # IInviteApi + implementations
│           ├── types.ts       # IInviteApi interface, CreateMember/PublicInvitationRequest
│           ├── index.ts       # resolveInviteApi() — resolver with cache
│           ├── public.ts      # Standalone fetchWorkspaceInvitationInfo(code, mode)
│           ├── accept.ts      # Standalone acceptInvitationPublic/declineInvitationPublic + InviteAcceptError
│           ├── demo-guest.ts  # DEMO_GUEST identity for mock-mode accept
│           ├── mock/MockInviteApi.ts
│           ├── local/LocalInviteApi.ts
│           └── rest/RestInviteApi.ts
├── hooks/                     # Custom React hooks
│   ├── useWorkspaceAvailability.ts # Single hook owning author + member entries + heat cells (CRUD + removeOccurrence)
│   ├── useAvailabilityInteractions.ts # Pointer/touch gesture handling, composes useGridKeyboard
│   ├── useGridKeyboard.ts     # Keyboard event handling (Delete, Backspace, Escape, Arrow keys)
│   ├── useAvailabilityExport.ts # Builds + downloads .meridian export file
│   ├── useAvailabilityImport.ts # File picker, parse, classify batches, applyImport
│   ├── useSlotDefaults.ts     # Default label/color/recurrence for new entries (localStorage)
│   ├── useBestSlots.ts        # Debounced best-slot computation (ref + revision counter)
│   ├── useTeamTimeSlots.ts    # Computes "Team Best Time" slots with author conflict + unavailability
│   ├── useUnavailability.ts   # CRUD for date-specific unavailable slots (createSlot + deleteSlot)
│   ├── useWeekNavigation.ts   # Week nav state, swipe, visible day count by breakpoint
│   ├── useGridModals.ts       # Centralizes grid modal state (selection, edit, delete, schedule)
│   ├── useInvitationPageState.ts # Invitation page state machine (load, accept, decline)
│   ├── useInvitations.ts      # Invitation CRUD: list, createMember, createPublic, revoke, refresh
│   ├── useInviteApi.ts        # IInviteApi from workspace context
│   ├── useOptimisticList.ts   # Generic optimistic update helper for list state
│   ├── useDocumentTitle.ts    # Sets document.title based on active tab
│   ├── useBreakpoint.ts       # Responsive breakpoint detection
│   ├── useCalendarApi.ts      # Calendar API from context
│   ├── useMemberApi.ts        # Member API from context
│   └── useToast.ts            # Toast notification helper
├── context/                   # React contexts
│   ├── AuthContext.tsx         # AuthProvider + useAuth() + authStateRef for route loaders
│   ├── WorkspaceContext.tsx    # Workspace-scoped API instances (initialized in WorkspaceLayout)
│   ├── ParticipantContext.tsx  # Selected members, color mapping, localStorage
│   ├── BestSlotsContext.tsx    # Best-slots, density, team time finder state, highlight key
│   └── TeamTimeFinderContext.tsx # Team time finder provider
└── components/
    ├── ErrorBoundary.tsx       # React error boundary wrapping HeatMapGrid
    ├── layout/
    │   ├── AuthLayout.tsx      # Auth guard layout: checks auth status, redirects to /login, renders <Outlet />
    │   ├── WorkspaceLayout.tsx # Workspace chrome: providers, nav bars, pending UI, <Outlet /> for tab pages
    │   ├── TopNavBar.tsx       # Top nav with tabs (delegates to WorkspaceSwitcher + ProfileMenu)
    │   ├── WorkspaceSwitcher.tsx # Workspace dropdown switcher
    │   ├── ProfileMenu.tsx     # Profile dropdown with export/import/reset actions, settings link, sign-out, legal links
    │   ├── BottomNavBar.tsx    # Mobile/tablet bottom navigation
    │   ├── ContentHeader.tsx   # Page title + BestSlotsBar
    │   ├── AppFooter.tsx       # Tagline + legal links + LinkedIn (used on LoginPage)
    │   └── ImportConfirmModal.tsx # Multi-file .meridian import review modal
    ├── pages/
    │   ├── LoginPage.tsx       # "Sign in with Google" + "See Demo"
    │   ├── MembershipPage.tsx  # Expired premium gate
    │   ├── SchedulePage.tsx    # Schedule view: grid, header, participant panel, FAB
    │   ├── TeamPage.tsx        # Team management + invitation section (admin only)
    │   ├── InvitationPage.tsx  # Public invitation landing (thin wrapper over useInvitationPageState)
    │   ├── InsightsPage.tsx    # Placeholder — "Coming soon"
    │   ├── ArchivePage.tsx     # Placeholder — "Coming soon"
    │   ├── SettingsPage.tsx    # Timezone picker (memberApi.updateTimezone) + CollaborationTimeSection (memberApi.updateCollaborationWindows)
    │   ├── NotFoundPage.tsx    # 404 page with "Return home" link
    │   └── CreateWorkspacePage.tsx # Workspace creation form (name, description)
    ├── grid/
    │   ├── HeatMapGrid.tsx     # Main grid orchestrator (scroll, paging, state, meeting selection)
    │   ├── AuthorOverlay.tsx   # Renders author entries + ghost (actions/layout prop groups)
    │   ├── MeetingActionBar.tsx # Mobile meeting action bar (delete + close)
    │   ├── SlotHighlightOverlay.tsx # Animated jello-pop highlight overlay
    │   ├── DayColumn.tsx       # Single day column with plain grid cells
    │   ├── DayHeaders.tsx      # Day label row (MON–SUN) with calendar dates
    │   ├── TimeLabels.tsx      # Hour labels on the left
    │   ├── MemberStripOverlay.tsx # Individual member availability lines
    │   ├── UnavailableOverlay.tsx # Meeting overlay (amber blocks, deletable, slotType=meeting only)
    │   ├── SuggestedZoneOverlay.tsx # Team time suggestion zones (3-tier color coding)
    │   ├── SlotEditModal.tsx   # Edit availability: label, time, recurrence toggle, color, defaults
    │   ├── DeleteChoiceModal.tsx # Delete recurring: "this occurrence" vs "all recurring"
    │   ├── SlotActionBar.tsx   # Mobile contextual action bar (edit/delete)
    │   └── blocks/
    │       ├── AuthorEntry.tsx # Interactive author block with visual segment splitting
    │       └── GhostEntry.tsx  # Preview during create/move/resize
    ├── insights/
    │   ├── BestSlotsBar.tsx    # Horizontal chip bar of top overlap slots
    │   ├── BestSlotChip.tsx    # Individual best-slot chip
    │   ├── InsightCards.tsx    # Global Density + Next Major Sync cards
    │   └── TeamTimeFinder.tsx  # "Team Best Time" panel with 3-tier color-coded cards
    ├── participants/
    │   ├── ParticipantPanel.tsx # Side panel / drawer with member list + insights
    │   ├── FullPanelContent.tsx # Inner panel content (member list, search, tabs, insights)
    │   ├── MemberRow.tsx       # Single member row with avatar + toggle
    │   ├── SearchBar.tsx       # Search input for member filtering
    │   └── TeamBar.tsx         # TeamFab (floating action button for mobile)
    ├── schedule/
    │   ├── ScheduleMeetingModal.tsx # Meeting form with title, participants, time, location, notes
    │   └── ParticipantList.tsx     # Editable member chip list with search-to-add
    ├── settings/
    │   └── CollaborationTimeSection.tsx # Editor for User.collaborationWindows (presets, validation, save)
    ├── team/
    │   ├── TeamHeader.tsx          # Title, member count, search bar
    │   ├── TeamMemberCard.tsx      # Member details with CollaborationBadge
    │   ├── PendingRequestCard.tsx  # Pending join request: approve/decline
    │   ├── RemoveMemberModal.tsx   # Confirmation modals
    │   ├── RevokeInvitationModal.tsx # Revoke invitation confirmation modal
    │   ├── InvitationSection.tsx   # Admin invitation list with create button, filters accepted emails
    │   ├── InvitationCard.tsx      # Invitation display: stats, expiry, useCount indicator
    │   ├── CreateInvitationModal.tsx # Public/email toggle, expiration, max uses, approval checkbox
    │   └── CollaborationBadge.tsx  # Horizontal time ruler for collaboration windows
    └── ui/
        ├── Modal.tsx           # Animated modal with focus trap (portaled to document.body)
        ├── Button.tsx          # CVA-based button (variants: ghost, outline, destructive; sizes: sm, lg, pill)
        ├── SidePanel.tsx       # Animated sliding side panel with backdrop
        ├── InputField.tsx      # Styled text input
        ├── TimezonePicker.tsx  # Searchable timezone combobox (IANA, long names, abbreviations, sorted by offset)
        ├── Toast.tsx           # Toast notification system
        └── Tooltip.tsx         # Tooltip component
```

---

## URL Routing

React Router v7 in library mode (SPA, no SSR). Route tree defined via `createBrowserRouter` in `src/router.tsx`. Navigation uses `useNavigate()` from `react-router` — no custom router, no `popstate` listeners, no `history.pushState/replaceState` calls.

### Route Tree Structure

```
createBrowserRouter([
  /login            → LoginRoute (redirects to / if already authenticated)
  /auth/callback    → AuthCallbackPage (Google OAuth redirect handler)
  /invite/:code     → InvitationPage (public, outside AuthLayout)
  /membership       → MembershipPage (outside AuthLayout to avoid redirect loop)

  AuthLayout (loader: authLoader, errorElement: RootErrorPage)
    /                 → rootRedirectLoader → redirect to last-used workspace
    /create-workspace → CreateWorkspacePage

    /workspaces/:slug (loader: workspaceLoader, errorElement: NotFoundPage)
      index           → redirect to 'schedule'
      schedule        → SchedulePage (lazy)
      team            → TeamPage (lazy)
      insights        → InsightsPage (lazy)
      archive         → ArchivePage (lazy)
      settings        → SettingsPage (lazy)

  *                   → NotFoundPage (catch-all 404)
])
```

### Route Layers

| Layer | Component | Responsibility |
|-------|-----------|---------------|
| Public routes | `LoginRoute`, `AuthCallbackPage`, `InvitationPage`, `MembershipPage` | Render without auth check |
| Auth layout | `AuthLayout` | Guards all authenticated routes; `authLoader` checks `authStateRef`, redirects to `/login` or `/membership` |
| Workspace layout | `WorkspaceLayout` → `WorkspaceChrome` | `workspaceLoader` resolves slug → workspace; renders nav bars + `<Outlet />` for tab pages |
| Tab pages | `SchedulePage`, `TeamPage`, etc. | Lazy-loaded leaf routes swapped via `<Outlet />` |

### Loaders

Loaders are thin — they only handle auth gating and workspace resolution. All data fetching stays in hooks + context.

- **`authLoader`**: Reads `authStateRef.current` (set by `AuthProvider`). If unauthenticated → `redirect('/login?returnUrl=...')`. If membership-required → `redirect('/membership')`.
- **`workspaceLoader`**: Fetches workspaces via `fetchUserWorkspaces()`, resolves slug, persists last-used to localStorage. Throws `Response(404)` for invalid slugs.
- **`rootRedirectLoader`**: Resolves last-used workspace from localStorage → `redirect('/workspaces/{slug}/schedule')`. If no workspaces → `redirect('/create-workspace')`.

### URL Patterns

| URL Pattern | Auth | Page |
|-------------|------|------|
| `/login` | No | Login page (redirects home if already authenticated) |
| `/auth/callback` | No | Google OAuth redirect handler |
| `/invite/:code` | No | Invitation landing page (accept/decline) |
| `/membership` | No | Expired premium gate |
| `/` | Yes | Redirects to last-used or first workspace |
| `/create-workspace` | Yes | Create workspace form |
| `/workspaces/:slug/schedule` | Yes | Schedule page |
| `/workspaces/:slug/team` | Yes | Team management page |
| `/workspaces/:slug/insights` | Yes | Insights (placeholder) |
| `/workspaces/:slug/archive` | Yes | Archive (placeholder) |
| `/workspaces/:slug/settings` | Yes | Settings (timezone + collaboration time) |

Routes use workspace **slugs** (not IDs) in URLs. Valid tabs: `schedule`, `team`, `insights`, `archive`, `settings`.

**Navigation API**: `useNavigate()` from `react-router`. All components use `navigate('/workspaces/${slug}/${tab}')` for workspace navigation.

---

## Authentication & Login

### Login Page

Two paths (both implemented by `LoginPage` calling `useAuth()` actions — there is no synchronous local-only login):

- **"Sign in with Google"** → calls `loginRedirect()`, which redirects the browser to Google's OAuth Authorization Code endpoint regardless of `envMode`. The completion handler (`AuthCallbackPage`) then either does a client-side token exchange (local mode, `VITE_GOOGLE_CLIENT_SECRET`) or a backend code exchange (`POST /api/auth/google` in prod) and finally calls `loginFromSession(profile, mode)` to persist `userId` + profile to localStorage and set status to `ready`.
- **"See Demo"** → calls `enterDemo()`, which sets `mode: 'mock'` in-memory using the seeded `DEMO_USER` and ephemeral mock APIs. It does **not** touch localStorage and therefore does not survive a page reload.

### Auth Flow

`AuthProvider` manages authentication. `resolveMode()` reads `VITE_API_MODE` env var (default: `'local'`). Mock mode is only set in-memory via `enterDemo()`.

- `envMode === 'local'` → check for stored userId; if found → `ready` + restore user; if not → `unauthenticated` → show LoginPage → Google OAuth redirect → `/auth/callback` → client-side token exchange with `VITE_GOOGLE_CLIENT_SECRET` → decode ID token → build `AuthMeResponse` from Google claims → `loginFromSession(profile, 'local')`
- `envMode === 'prod'` → `GET /api/auth/me` (cookie-based) → if valid → `ready`; if 401 → `unauthenticated` → show LoginPage → Google OAuth redirect → `/auth/callback` → `POST /api/auth/google` (backend code exchange) → `loginFromSession(profile, 'prod')`

`useAuth()` exposes: `status`, `mode`, `userId`, `user` (AuthMeResponse with `id`, `email`, `displayName`, `avatarUrl`, `timezone`, `plan`, `tenantId`, `availableWorkspaces`), `login` (no-op, deprecated), `loginRedirect`, `loginFromSession`, `enterDemo`, `logout`.

### `authStateRef` Bridge

Route loaders run outside React's render tree and cannot call `useAuth()`. `AuthContext.tsx` exports a stable ref `authStateRef: { current: AuthContextValue | null }` that is updated on every state change inside `AuthProvider`. The `authLoader` in `router.tsx` reads this ref to check auth status.

### Auth Layout

`AuthLayout` (route element wrapping all authenticated routes) performs a dual guard:
1. **Loader** (`authLoader`): checks `authStateRef` — redirects to `/login?returnUrl=...` if unauthenticated, to `/membership` if membership-required
2. **Component**: watches `useAuth().status` and calls `revalidator.revalidate()` when auth status changes (e.g. after `loginFromSession` or `enterDemo`), ensuring loaders re-run with fresh auth state

**Return URL support**: When `authLoader` redirects to `/login`, it appends the current pathname as `returnUrl`. After login, `AuthCallbackPage` reads the return URL from `sessionStorage` (set by `loginRedirect()`) and navigates there via `useNavigate()`.

### Workspace Resolution

Workspace resolution is handled by `workspaceLoader` in `router.tsx`:
1. Fetch workspaces via `fetchUserWorkspaces(mode, userId, user)`
2. Match slug from URL params → if not found, throw `Response(404)` (caught by workspace `errorElement`)
3. Persist last-used workspace slug to localStorage

The `rootRedirectLoader` handles `/` → resolve last-used workspace from localStorage → `redirect('/workspaces/{slug}/schedule')`. If no workspaces exist → `redirect('/create-workspace')`.

### 404 Handling

Two layers of error boundaries, both using React Router's `errorElement`:
- **Workspace route**: `workspaceLoader` throws `Response(404)` for invalid slugs → renders `NotFoundPage` inside the auth layout
- **Catch-all route**: `{ path: '*' }` renders `NotFoundPage` for completely unknown URLs
- **Root error**: `RootErrorPage` on the auth layout catches unexpected errors

### Profile Menu

`TopNavBar` includes a `ProfileMenu` dropdown with:
- User display name + mode label ("Local mode" / "Demo mode" / "Online")
- Settings link (navigates to `/workspaces/{slug}/settings`)
- In local/demo mode: `.meridian` Export Availability and Import Availability actions
- On **mobile** in local/demo mode: a Reset action (the desktop equivalent lives in the top bar as a separate `ResetButton`)
- "Sign out" button (calls `logout()`)
- Legal links (`LEGAL_PAGES` from `lib/app-meta.ts`) and a LinkedIn link in the footer of the menu

---

## API Architecture

### Pattern: Interface → Resolver → Implementation

Each API domain (calendar, member, workspace, invite) follows:
1. **Interface** (`types.ts`): e.g. `ICalendarApi`, `IInviteApi`
2. **Resolver** (`index.ts`): resolves `mock`, `local`, or `prod` implementation, caches per `${mode}:${userId}:${workspaceId}` (mode is part of the key so the same user+workspace pair across e.g. local and prod don't collide)
3. **Implementations**: `Mock*Api` (in-memory), `Local*Api` (localStorage), `Rest*Api` (HTTP)

All `Rest*Api` classes use the `/api/` path prefix so their request paths match the backend route table in `infra/lib/backend-stack.ts` (e.g. `/api/workspaces/{wsId}/availability`). Classes with a shared `this.prefix` (`RestCalendarApi`, `RestMemberApi`, `RestInviteApi`) set it to `/api/workspaces/${workspaceId}` in the constructor. `RestWorkspaceApi` prefixes each path individually. Code-scoped invite paths use `/api/invitations/${code}`.

Resolvers accept `(workspaceId, mode?, userId?)`. The invite resolver additionally receives an `InviteApiContext` with workspace metadata (tenantId, slug, name, description, inviterName) for backward compatibility, though mock/local factories only use `(workspaceId, tenantId, currentUserId)`.

### Save Guard Decorator

`SaveGuardCalendarApi` wraps any `ICalendarApi` implementation as a transparent decorator, applied inside `resolveCalendarApi()` before caching. It eliminates race conditions caused by rapid user gestures (move-release-move-release) without changing any consumer code.

| Method | Behavior |
|--------|----------|
| `updateAvailability` | Debounced per slot ID (400ms trailing). Aborts superseded in-flight requests via `AbortController`. |
| `createAvailability`, `deleteAvailability` | Guards polls while in-flight (no debounce — one-shot actions). |
| `createUnavailability`, `deleteUnavailability` | Guards polls while in-flight. |
| `onAvailabilityChanged` | Suppresses poll delivery while any mutation is in-flight. Triggers a single reconciliation `getAuthorAvailability` fetch when the last mutation settles. |
| All read methods | Pure pass-through delegation. |

The companion `useOptimisticList` hook uses a snapshot stack (not a single ref) so concurrent in-flight mutations each capture the correct rollback point.

### Simulated Network Proxy (mock-only)

`withSimulatedLatency` (`services/api/mock/SimulatedNetworkProxy.ts`) is a generic JS-`Proxy`-based decorator applied to every `Mock*Api` at resolve time. Mock implementations themselves are pure in-memory business logic — no `delay(...)` / `jitteredDelay(...)` calls — and this decorator layers simulated wire latency on top of them uniformly.

**Layer order (strict)**:

```
Consumer -> SaveGuardCalendarApi -> SimulatedNetworkProxy -> MockCalendarApi
                                 -> (no SaveGuard for member/invite/workspace)
```

`SaveGuard` is always outermost so its debounce/cancel operates on user-intent time; the latency proxy always comes next, wrapping the real mock API.

**Method classification** (structural, relies on naming conventions):

| Prefix | Treatment |
|--------|-----------|
| `on*`  | Pass-through (pub/sub; unsubscribe handles must return synchronously) |
| `get*` | Fixed read latency (`policy.readMs`) |
| other  | Jittered mutation latency (`policy.mutationRangeMs`) |

**AbortSignal honoring**: if a caller passes an `AbortSignal` (e.g. `SaveGuardCalendarApi` forwarding `controller.signal` into `updateAvailability`), the simulated delay races against the signal and rejects with `AbortError` on abort. This closes the gap where a superseded mutation would previously still resolve after its full jitter even though SaveGuard had already cancelled it.

**Profiles** via `VITE_MOCK_LATENCY`: `off` | `fast` | `realistic` (default) | `slow`. `off` makes the app instant for tests/demos; `slow` exaggerates latency to show off SaveGuard behavior.

**Scope**: applied in each resolver's mock branch only. Local mode stays latency-free (localStorage is already local); prod never sees the proxy.

### ICalendarApi Methods

`getWorkspaceAvailability(weekStart)`, `getAuthorAvailability(weekStart?)`, `createAvailability`, `updateAvailability(request, signal?)`, `deleteAvailability`, `getUnavailability`, `createUnavailability`, `deleteUnavailability`, `onAvailabilityChanged`

`getWorkspaceAvailability` returns the full week's availability (author + others) in a single round-trip; `useWorkspaceAvailability` slices it locally to derive author entries, per-member entries, and the heat map. `updateAvailability` accepts an optional `AbortSignal` so `SaveGuardCalendarApi` can cancel superseded mutations.

### IMemberApi Methods

`getCurrentUser`, `getMembers`, `getMemberById`, `deleteMember`, `approveMember`, `rejectMember`, `updateTimezone`, `updateCollaborationWindows`

### User-Level Profile Fields (timezone, collaborationWindows)

`timezone` and `collaborationWindows` are stored on the `User` entity — one source of truth per user that applies across every workspace they belong to. The `TeamMember` read model (returned by `getMembers()`) is derived by joining `User` + `Membership` at the API layer, so it always carries the current values.

**Write path (mock/local)**: `updateTimezone` and `updateCollaborationWindows` perform a single `putUser()` call on the `User` entity. No fan-out is needed — the `resolveTeamMember` join produces the correct values at read time from the updated User record.

**Write path (REST)**: Both methods `PATCH /workspaces/:wsId/members/me` with a partial body (`{ timezone }` or `{ collaborationWindows }`). The server is expected to interpret these fields as user-profile writes. The interface signature does not change if a dedicated `PATCH /users/me` endpoint is later introduced.

**UI refresh**: `SettingsPage` calls `updateCurrentUser({ ... })` on success to mutate `WorkspaceContext.currentUser` immediately; `TeamPage` subscribes to those fields and merges them into its local `members[]` state so the Team page reflects the change without re-fetching.

**Future extension points** (deliberately not implemented): `UserPreferences.workspaceOverrides?: Record<WsId, CollaborationWindow[]>` and `tenantOverrides?: Record<TenantId, CollaborationWindow[]>` would allow per-scope overrides while keeping `collaborationWindows` as the default. The read projection becomes `workspaceOverride ?? tenantOverride ?? default`. Widening to narrower scopes later is additive and requires no migration.

### IInviteApi Methods

`createMemberInvitation`, `createPublicInvitation`, `getInvitations`, `revokeInvitation`, `getInvitationByCode`, `acceptInvitation` → `AcceptResult`, `declineInvitation` (no-op)

### Standalone Invite Functions (Outside WorkspaceProvider)

`InvitationPage` renders outside `WorkspaceProvider`, so it cannot use `useInviteApi()`. Two standalone modules handle this:

- `invite/public.ts` — `fetchWorkspaceInvitationInfo(code, mode)`: fetches invitation details from the appropriate store
- `invite/accept.ts` — `acceptInvitationPublic(code, mode, user)` / `declineInvitationPublic(code, mode)`: standalone accept with validation guards (expiry, capacity, already-member), member creation in mock mode, prod HTTP POST. Named with `Public` suffix to disambiguate from `IInviteApi` interface methods.

### Mock Data Layer

- **MockStore**: In-memory store with flat `Map` collections per entity type (users, tenants, workspaces, memberships, availability, unavailability, invitations) mirroring DynamoDB tables. Provides CRUD methods plus derived join helpers (`resolveTeamMember`, `resolveWorkspace`, `resolveWorkspaceInvitationInfo`, `resolveMemberCount`).
- **Seed data**: Six isolated files under `mock/seed/` — one per entity. Users are deduplicated across workspaces; memberships are a flat list of user-workspace pairs with roles.
- **Three seeded workspaces**: `demo-workspace`, `acme-engineering`, `side-project` — workspace data stored as `WorkspaceRecord` (no derived fields); members and availability linked via memberships.
- **Availability generator**: `availability-generator.ts` produces seeded pseudo-random availability stamped with each member's timezone, capped at `DAY_END_MINUTE` (1425)
- **MOCK_USER**: Jordan Rivera (`user-001`) with email `jordan@meridian.dev` — built from MockStore via `buildUserResponse(CURRENT_USER_ID, …)`
- **DEMO_USER**: Alex Demo (`demo-user`) with email `alex@demo.meridian.dev` — entered via `enterDemo()`; uses the browser's resolved IANA timezone
- **DEMO_GUEST**: Alex Guest (`user-guest-001`) — used when accepting invitations in demo mode to avoid self-accept

### Local Storage Layer

- **LocalStore**: `localStorage`-backed store class with the same interface as MockStore. Persists flat collections per user. Includes a per-instance read cache (`Map<string, unknown[]>`) that memoizes `JSON.parse` results and is invalidated on writes.
- **Singleton access**: `getLocalStore(userId)` returns a cached instance per userId. All API factories and standalone modules share the same instance in a session, maximizing read-cache hits. `resetLocalStore()` clears the singleton cache (called alongside `clearAllLocalData` on reset).
- **User-partitioned**: All keys scoped as `meridian:local:{userId}:{collection}` (e.g., `meridian:local:user-001:users`, `meridian:local:user-001:memberships`)
- **Bootstrap**: On first access, bootstraps a default User, Tenant, Workspace, and Membership for the current user. No seeded availability.
- **Schema versioning**: `LOCAL_SCHEMA_VERSION` (currently `1`) per-user; automatic wipe on version mismatch
- **LRU eviction**: Max 5 user partitions; least-recently-used evicted automatically
- **UnavailableSlot scoping**: `UnavailableSlot` has optional `workspaceId` and `ownerId` fields. LocalStore sets these on write and filters by them on read, avoiding the need for external tagging.
- **Role derivation**: Local API factories look up the user's `workspaceRole` from the membership store at factory time rather than defaulting to `'admin'`.
- **Reset button**: Visible in local AND demo mode. Local: clears current user's partition + singleton cache. Demo: calls `resetLocalStore()` + `resetMockStore()` to clear API caches and reinitialize (fresh mock data).

---

## Key Types

```typescript
type Recurrence = 'weekly' | 'once';
type UnavailableSlotType = 'meeting' | 'deleted-occurrence';
type ApiMode = 'mock' | 'local' | 'prod';
type InvitationStatus = 'active' | 'accepted' | 'revoked' | 'expired';
type MembershipStatus = 'active' | 'pending';
type AuthorConflictTier = 'free' | 'conflict' | 'partial';
interface MinuteRange { startMinute: number; endMinute: number; }
interface WorkspaceSummary { id: string; name: string; slug: string; role: WorkspaceRole; status: 'active' | 'pending'; }

interface Availability {
  id: string; workspaceId: string; ownerId: string;
  type: 'author' | 'other';
  slot: TimeSlot;
  recurrence: Recurrence;
  date?: string;           // ISO date, required when recurrence === 'once'
  label?: string; color?: string;
  createdAtUtc: string; updatedAtUtc: string;
}

interface UnavailableSlot {
  slotType: UnavailableSlotType;
  date: string;            // ISO date
  startMinute: number; endMinute: number;
  title?: string;          // for meetings
  participantCount?: number;
  acceptedCount?: number;
  workspaceId?: string;    // set by LocalStore on write for scoped queries
  ownerId?: string;        // set by LocalStore on write for scoped queries
}

interface TimeSlot { day: Day; startMinute: number; endMinute: number; timezone: string; }
interface AvailabilityPatch { slot?; label?; color?; recurrence?; date?; }

interface Invitation {
  id: string; workspaceId: string; tenantId: string; code: string;
  email?: string;          // absent = public invitation
  status: InvitationStatus;
  description?: string;
  expiresAtUtc?: string;
  maxUses?: number;        // public only — cap on joins
  useCount: number;
  requiresApproval: boolean;
  createdAtUtc: string; createdBy: string;
  acceptedBy?: string; acceptedAtUtc?: string;
}

interface Subscription {
  plan: 'free' | 'premium';
  status: 'active' | 'expired' | 'trial';
  trialEndsAtUtc?: string; expiresAtUtc?: string;
}

interface User {
  id: string; email: string; displayName: string; avatarUrl?: string;
  timezone: string; collaborationWindows: CollaborationWindow[];
  subscription: Subscription;
  createdAtUtc: string; updatedAtUtc: string;
}

interface Membership {
  userId: string; workspaceId: string;
  role: WorkspaceRole; status: MembershipStatus;
  joinedAtUtc?: string; joinedVia?: string; source?: 'imported';
}

interface AcceptResult {
  workspaceId: string;
  slug: string;
  status: 'joined' | 'pending_approval';
}

interface TeamMember {
  id: string; displayName: string; avatarUrl?: string;
  role?: string;           // legacy free-text label (vestigial; not used for authorization)
  timezone?: string;
  workspaceRole: WorkspaceRole;
  membershipStatus: MembershipStatus;
  joinedAtUtc?: string;    // ISO timestamp when membership became active
  joinedVia?: string;      // invitation ID that created this member
  source?: 'imported';     // set when member was created via .meridian import
  collaborationWindows?: CollaborationWindow[];
}
```

---

## Visual Rendering

### AuthorEntry — Visual Segment Splitting

`AuthorEntry` receives `unavailableSlots` for its day. It computes visible segments by subtracting all unavailability (both `meeting` and `deleted-occurrence`) from the entry's time range. Each segment renders as a separate div within an invisible full-height container. All segments share the same ID and interaction handlers — dragging any segment moves/resizes the whole entry.

- Label + recurrence icon in the first segment
- Time label in each sufficiently tall segment
- Resize handle on the last segment
- Edit/delete buttons on the outer container (desktop hover, mobile action bar)

### UnavailableOverlay — Meeting Blocks

Only renders slots with `slotType === 'meeting'`. Amber-themed (warm background, dark amber text). Shows title, participant acceptance count, time range. Delete button on hover (desktop) or tap-to-select + action bar (mobile). `pointer-events-none` container with `pointer-events-auto` on individual blocks.

### Z-Index Stacking

Centralized as `@theme` custom properties in `index.css`:

| Token | Value | Component |
|-------|-------|-----------|
| `--z-member-strip` | 5 | MemberStripOverlay |
| `--z-highlight` | 8 | SlotHighlightOverlay (jello pop) |
| `--z-author` | 10 | AuthorOverlay + AuthorEntry |
| `--z-meeting` | 12 | UnavailableOverlay (meetings) |
| `--z-suggestion` | 15 | SuggestedZoneOverlay |
| `--z-ghost` | 20 | GhostEntry |
| `--z-nav` | 50 | Navigation bars |
| `--z-modal` | 60 | Modal overlays |

Layout heights are also centralized: `--top-bar-h-mobile` (3rem), `--top-bar-h` (4rem), `--bottom-bar-h` (4rem), `--footer-h` (2.25rem — used by `LoginPage` and `AppFooter`).

---

## Data Flow

```
API (mock/local/REST)
  ├── useWorkspaceAvailability(weekStart, viewerTz, weekDates)
  │     → Single fetch of getWorkspaceAvailability returns:
  │         • authorAvailability  — entries with type='author' (author CRUD + removeOccurrence)
  │         • allAvailability     — full week, used by getMemberEntries(memberId) for strips
  │         • heatCells           — derived via buildHeatMap(allAvailability, viewerTz, weekDates)
  └── useUnavailability(weekStart) → UnavailableSlot[] (create + delete)

HeatMapGrid (orchestrator, owns ghostSlot state)
  ├── computeEffectiveAvailability(declared, weekDates)
  │     → merges recurring + date-matched once entries (no subtraction)
  ├── toViewerCoordAvailability(effective, viewerTz, weekDates)
  │     → re-projects author entries into viewer-tz coordinate space so best-slot
  │       suggestions, conflict detection, and slot highlighting all line up with
  │       what's actually rendered on the grid
  ├── useBestSlots(effectiveForViewer, ghostSlot, cells, selectedIds)
  ├── useTeamTimeSlots(cells, selectedIds, duration, enabled, effectiveForViewer, unavailableSlots, viewerTz)
  │     → author conflict checks unavailability too
  ├── AuthorOverlay receives actions + layout prop objects, consumes useSlotDefaults internally
  │     → passes unavailableSlots to AuthorEntry per day
  └── UnavailableOverlay renders slotType=meeting blocks with delete
```

### computeEffectiveAvailability

Simple merge — **no subtraction**:
1. Include all `weekly` entries (always show)
2. Include `once` entries whose `date` matches the visible week
3. Sort: weekly first, then once by `createdAt` ascending

The unavailability layer is handled visually by `AuthorEntry` segments and `UnavailableOverlay`, not by this function.

---

## Interaction Model

### Desktop
- **Create**: Drag on empty grid
- **Move**: Drag any block (moves the whole entry even if visually split)
- **Resize**: Drag bottom handle
- **Select/Edit/Delete**: Click, double-click, or hover icons
- **Keyboard**: Arrow keys nudge; Delete/Backspace triggers delete choice

### Mobile
- **Create**: Long-press + drag
- **Move/Resize**: Tap to select, then drag
- **Edit/Delete**: `SlotActionBar` slides up at bottom
- **Meeting delete**: Tap meeting → `MeetingActionBar` slides up with delete + close

### Delete Behavior
- **Recurring entry**: `DeleteChoiceModal` → "Delete this occurrence" (creates `slotType: 'deleted-occurrence'`) or "Delete all recurring" (removes template)
- **Once-off entry**: Direct delete, no choice dialog
- **Meeting**: Delete button on overlay (desktop hover) or mobile action bar

### Slot Edit Modal
- Activity label, start/end time, recurrence toggle (Weekly/One-time), color palette
- "Set as default" persists label + color + recurrence to localStorage
- When switching to once: date auto-set from weekDates

---

## Team Best Time

- **3-tier color coding**: Emerald (author free), Amber (partial), Slate (conflict/unavailable)
- **Author conflict** checks both availability AND unavailability — a meeting during the window = conflict
- **Up to 10 results**, sorted: author-free first, then by team count, then match percent
- **Suggested zones** on grid: clickable → `ScheduleMeetingModal`
- **Scheduling** creates `UnavailableSlot` with `slotType: 'meeting'`, title, participant count

---

## Invitation System

### Invite Link Encoding

Invitation codes are base64-encoded payloads with an optional mode prefix:

```
Prod:   btoa("tenantId:workspaceId:invitationId.hmacSignature")
Mock:   btoa("mock:tenantId:workspaceId:invitationId.hmacSignature")
Local:  btoa("local:tenantId:workspaceId:invitationId.hmacSignature")
```

- The mode is self-contained in the code — no URL query parameters needed
- If no mode prefix, defaults to `prod`
- HMAC-SHA256 signature key: `email.toLowerCase()` for email invitations, `"public"` for public invitations
- Full invite URL: `{origin}/invite/{code}`

### Invitation Types

| Type | Created By | `email` field | `maxUses` | Copy link? |
|------|-----------|---------------|-----------|------------|
| **Email (member)** | Admin via modal | Set to email | N/A | Yes |
| **Public** | Admin via modal | Absent | Optional cap | Yes |

### Invitation Card Display (Admin Team Page)

- **Accepted email invitations** are filtered out of the admin list
- **Declined invitations** remain visible as "active" — the admin is not notified of a decline
- **Public invitations** show `useCount` as a static indicator (accepted member details are not embedded in the invitation)
- **Expiration date** shown when `expiresAtUtc` is set

### Accept / Decline Flow (InvitationPage)

`InvitationPage` is a public route rendering outside `WorkspaceProvider`. It runs a multi-phase state machine:

| Phase | Trigger | Behavior |
|-------|---------|----------|
| `loading` | Initial mount | Decode mode from code, fetch invitation info |
| `error` | Bad code, signature mismatch, or load failure | Show generic "invalid or removed" message (signed-email mismatch is collapsed into this phase by design — the UI does not distinguish so as not to leak which emails are valid) |
| `inactive` | Invitation revoked/expired/at-capacity | Show "no longer active" message |
| `ready` | Invitation valid | Show workspace info, accept/decline buttons |
| `accepting` | User clicks Accept | Call `acceptInvitationPublic(code, mode, user)` |
| `joined` | Accept returns `status: 'joined'` | Redirect to `/workspaces/{slug}/schedule` |
| `pending_approval` | Accept returns `status: 'pending_approval'` | Show "request submitted" message |
| `accept_error` | Accept throws | Show error banner with details (carries the original `info` so the user can retry) |

**Local mode** (`isPreviewOnly`): Buttons are disabled, warning message about "preview only" mode.

**Mock mode**: Uses `DEMO_GUEST` identity to avoid self-accept (current mock user is already a member).

**Decline**: Calls `declineInvitationPublic(code, linkMode)` (no-op) and navigates home. The admin sees no state change.

### Validation Guards (accept.ts + validation.ts)

Before accepting, `validateInvitationFromStore()` checks:
1. Status must be `active`
2. Not expired (`expiresAtUtc`)
3. Not at capacity (`useCount < maxUses` if set)
4. User not already a workspace member (checked via memberships collection)

On accept, `buildMembership()` creates a `Membership` with `joinedVia` set to the invitation ID and `status` of `pending` (if `requiresApproval`) or `active`. The membership is stored in MockStore/LocalStore, and `recordInvitationAccept()` increments `useCount` and records `acceptedBy`/`acceptedAtUtc` on the invitation.

---

## Timezone System

### Per-Slot Timezone Model

Every `TimeSlot` has a required `timezone: string` (IANA identifier). When a user creates or edits a slot, it is stamped with their current UI timezone. The stored timezone is immutable unless the slot is explicitly edited or moved.

### Viewer Timezone

Each user has a configured timezone (`TeamMember.timezone`, persisted via `memberApi.updateTimezone`). The Settings page (`/workspaces/{slug}/settings`) provides a `TimezonePicker` for changing it. The grid header shows a compact timezone label (offset) linking to settings.

### Conversion Layer (`tz-convert.ts`)

- `convertSlot(slot, viewerTz, weekDates)` → 0-2 `DisplaySlot[]` — converts a stored slot to viewer timezone, splitting cross-midnight into two segments
- `convertAvailabilityList(entries, viewerTz, weekDates)` → `ConvertedAvailability[]` with `displaySlot` for rendering
- `toViewerCoordAvailability(entries, viewerTz, weekDates)` → `Availability[]` rewritten so `slot` reflects viewer-tz coordinates (used for downstream suggestion/conflict math that has to match the rendered grid)
- `getOffsetDelta(fromTz, toTz)` → minute difference for collaboration badge shifting
- All display slots are clamped to `[0, DAY_END_MINUTE]` (0–1425)

### Where Conversion Applies

| Component | What it converts |
|-----------|-----------------|
| `AuthorOverlay` | Author entries → `displayMap` via `convertAvailabilityList` for rendering + interaction hooks |
| `MemberStripOverlay` | Member entries (from `useWorkspaceAvailability.getMemberEntries`) via `convertAvailabilityList` |
| `buildHeatMap` (`services/api/calendar/utils.ts`) | All non-author entries via `convertSlot` before bucketing into 30-min cells |
| `HeatMapGrid` | Author entries via `toViewerCoordAvailability` so `useBestSlots` / `useTeamTimeSlots` operate in viewer coordinates |
| `CollaborationBadge` | Shifts collaboration windows by `getOffsetDelta` |
| `SlotEditModal` | Converts stored slot to viewer tz on open; saves with viewer tz |

### Interaction + Timezone

When dragging/resizing a slot that was defined in a different timezone, `useAvailabilityInteractions` uses the `displaySlotMap` (pre-converted display coordinates) to initialize the ghost slot at the visually correct position. The slot's timezone updates to the viewer's current timezone only when the interaction is saved.

---

## Grid Configuration

### Time Boundaries

| Constant | Value | Purpose |
|----------|-------|---------|
| `DAY_START_HOUR` | 0 | First visible hour |
| `DAY_END_HOUR` | 24 | Visual grid rows (48 × 30min = 24h) |
| `DAY_END_MINUTE` | 1425 | Last usable slot (23:45) — clamping boundary |
| `GRID_GUTTER_PX` | 20px | Visual gutter below 23:45 (15min × MINUTE_PX) |
| `SLOT_HEIGHT` | 40px | Pixel height per 30-min row |

### Pixel Math

`minutesToPx(m) = (m / SLOT_MINUTES) * SLOT_HEIGHT` — no gap accumulation. `calculateSlotPosition` clamps to `[0, DAY_END_MINUTE]` so no overlay renders past 23:45. The last 15 minutes of the visual grid (23:45–00:00) serve as an empty gutter for bottom labels and resize handles.

---

## .meridian File Export / Import

### Export (`useAvailabilityExport`)

Exports current user's availability as a `.meridian` JSON file. Includes:
- Author info: userId, displayName, timezone
- Tenant + workspace: IDs and names
- Availability entries: `once` entries limited to ±30 days from today
- `exportedAtUtc` timestamp, format version

### Import (`useAvailabilityImport`, `ImportConfirmModal`)

Multi-file import with two-stage confirmation:
1. **Workspace mismatch warning** — if exported workspace differs from current
2. **Conflict classification** — each file is classified as:
   - `replace_own` — importing own data, replaces current availability
   - `replace_other` — member exists, replaces their data
   - `new_member` — unknown userId, creates an imported member (`source: 'imported'`)
3. **"Yes for all"** option for batch conflicts

`applyImport` (in `services/api/calendar/import.ts`) processes the parsed file into the tenant data store, creating or replacing member entries as needed.

### Security

Imported data is sanitized: strings are length-limited, slot values are validated as numbers, `color` property was removed from the format to prevent XSS via CSS injection.

---

## Provider Hierarchy

```
AuthProvider                     → auth status, mode, userId, user, login/enterDemo/logout
  └── RouterProvider             → React Router v7, renders route tree
        ├── LoginRoute           → /login (public, redirects if authenticated)
        ├── AuthCallbackPage     → /auth/callback (public, Google OAuth)
        ├── InvitationPage       → /invite/:code (public, standalone, no WorkspaceProvider)
        ├── MembershipPage       → /membership (public)
        └── AuthLayout           → auth guard (loader checks authStateRef, renders <Outlet />)
              ├── CreateWorkspacePage → /create-workspace
              └── WorkspaceLayout    → /workspaces/:slug (loader resolves workspace)
                    └── WorkspaceProvider → receives workspace + workspaces from loader
                          └── ParticipantProvider → selected member IDs, colors
                                └── BestSlotsProvider → best slots, density, team time
                                      └── TeamTimeFinderProvider
                                            └── WorkspaceChrome → nav bars + <Outlet /> (tab pages)
```

---

## Responsive Design

| Breakpoint | Columns | Nav | Panel | Block actions |
|-----------|---------|-----|-------|---------------|
| Desktop | 7 | Top nav tabs (4 tabs, Settings via ProfileMenu) | Right sidebar (320px) | Inline hover |
| Tablet | 5 | Top + 5-tab bottom nav (Schedule, Team, Insights, Archive, Settings) | Collapsed (64px) | Inline |
| Mobile | 3 | Top + 5-tab bottom nav (Schedule, Team, Insights, Archive, Settings) | Drawer via FAB | Bottom action bar |

---

## TypeScript Rules

1. `erasableSyntaxOnly: true` — no `enum`, no parameter properties
2. `verbatimModuleSyntax: true` — `import type { ... }` required
3. `noUnusedLocals/noUnusedParameters: true` — prefix unused with `_`
4. `private readonly` for class fields set once
5. No exported implementation classes — only `create*Api()` factories

---

## Lessons Learned

### Security: returnUrl Validation

`authLoader` and `LoginRoute` validate `returnUrl` to prevent open redirect attacks. The guard rejects protocol-relative URLs (`//evil.com`) and backslash prefixes (`/\evil.com`): `url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\')`.

### Security: Invite HMAC Is UX-Only

The client-side HMAC in `invite-link.ts` uses predictable keys (email or `'public'`). It exists solely to detect email mismatches in the UI and **must never** serve as an authorization gate. The server must independently verify invitation validity on the accept endpoint.

### Security: URL Path Encoding

`RestInviteApi` uses `encodeURIComponent(code)` when interpolating invitation codes into URL paths to prevent URL mis-parsing or path traversal.

### Hook Dependency Stability

`useToast()` returns a new object reference on every render (because it bundles the `toasts` array via `useSyncExternalStore`). If you put the whole `toast` object in a `useCallback` dependency array, the callback is recreated every render, which triggers any `useEffect` depending on it — infinite loop. **Always destructure only the stable function references**: `const { success, error } = useToast()`.

### Pages Outside WorkspaceProvider

Any page rendered before workspace resolution (e.g. `InvitationPage` on `/invite/{code}`) cannot use workspace-scoped hooks (`useInviteApi`, `useMemberApi`, etc.). These pages need standalone API functions that accept mode and create their own API instances. This is why `invite/accept.ts` and `invite/public.ts` exist as standalone modules.

### Mode Encoding in Links

Rather than relying on URL query parameters for API mode, the mode is encoded directly in the base64 invitation payload. This makes links self-sufficient — a link from demo mode works correctly regardless of the recipient's environment settings. Default is `prod` when no prefix is present.

### Optimistic Updates Need Rollback Context

`useOptimisticList` applies the optimistic change immediately, then runs the API call. If the API call fails, it rolls back to a snapshot taken before the optimistic change. The hook uses a **snapshot stack** (not a single ref) so that concurrent in-flight mutations each capture the correct rollback point — a single ref would be overwritten by the second mutation before the first settles.

### Rapid Mutations Need Transport-Level Guards

Optimistic UI alone does not prevent race conditions from rapid move-release-move-release gestures. Multiple in-flight PATCH requests for the same slot can arrive at the server out of order, and poll responses can overwrite optimistic state with stale data. The `SaveGuardCalendarApi` decorator handles this at the API transport layer (trailing debounce per resource ID, `AbortController` cancel-on-supersede, poll suppression during mutations) so that hook and component code remains unchanged. The decorator pattern keeps concerns separated: React state handles visual responsiveness; the decorator handles network safety.

### Mocks Should Not Simulate Transport; Compose It

Scattering `delay(...)` calls across every mock method mixes two concerns — business logic and transport behavior — and produces subtle bugs: a superseded `updateAvailability` aborted by SaveGuard would previously still resolve after its full jitter because `jitteredDelay` ignored `AbortSignal`. The fix is a **composable transport layer**: mocks stay pure, and `withSimulatedLatency` (a JS-`Proxy`-based decorator) adds latency, classifies methods by `get*` / `on*` / mutation naming, and honors `AbortSignal` uniformly. Layer order is strict: `SaveGuard(SimulatedNetwork(Mock))` — the latency proxy is always the inner wrap so SaveGuard's cancellation can actually interrupt simulated delay. Latency becomes a single env-tunable policy (`VITE_MOCK_LATENCY`) instead of four hard-coded per-file constants.

### Entity Isolation Eliminates Fan-Out

`timezone` and `collaborationWindows` were previously denormalized onto each workspace `TeamMember` record, requiring mock/local writes to fan out across all workspaces. After entity isolation, these fields live on the `User` entity. A single `putUser()` call updates the source of truth, and `resolveTeamMember` dynamically joins the current value at read time. The historical fan-out lesson is preserved here as context for why the `User` entity was introduced.

### `declineInvitation` Is a No-Op by Design

Declining simply means "not accepted." The admin should not see that someone declined — the invitation stays active and will naturally expire or be manually revoked. This avoids unnecessary negative feedback loops.

### Mock IDs Must Be Stable

Demo-mode workspace IDs and tenant IDs are hardcoded constants. This ensures that invitation codes generated in one session decode correctly in another, and that the `DEMO_GUEST` identity can find and join the correct workspace.

### Pixel Positioning Must Match Grid Cells

`minutesToPx` must use `SLOT_HEIGHT` (40px) per slot — not `SLOT_HEIGHT + CELL_GAP`. Any per-slot gap accumulates over 48 rows: at the bottom of the grid the drift reaches 48px, causing overlays to render past the grid boundary. DayColumn cell borders provide visual separation without adding height (border-box model).

### Timezone Interactions Require Display Coordinates

When dragging/resizing a slot defined in a different timezone, the interaction hook must use the pre-converted *display* coordinates (from `displaySlotMap`) — not the raw stored coordinates. Otherwise the ghost slot "jumps" because the offset calculation is based on the wrong starting position. The slot's timezone is updated to the viewer's current timezone only on save.

### Clamp All Display Paths to DAY_END_MINUTE

Every code path that produces display coordinates must clamp `endMinute` to `DAY_END_MINUTE` (1425). This includes: `convertSlot` (both same-tz and cross-tz paths), `buildHeatMap` fallback, `MemberStripOverlay` fallback (when `weekDates` is unavailable), `AuthorOverlay` fallback, and `calculateSlotPosition`. Missing any single path causes visual overflow into the gutter.

### Use `tsconfig.app.json` for Type Checking

The root `tsconfig.json` has an empty `files` array. Running `tsc --noEmit` on the root config reports zero errors because it checks nothing. Always use `npx tsc --noEmit -p tsconfig.app.json` to target the actual application source.

### Security: Dual-Token Strategy (localStorage vs httpOnly)

Mock mode uses a placeholder token in `localStorage` (`meridian:auth-token`). Local mode authenticates via real Google OAuth (client-side token exchange using `VITE_GOOGLE_CLIENT_SECRET`) and persists the user profile in `localStorage`; the CSP `connect-src` in `index.html` allows `https://oauth2.googleapis.com` for this exchange. Production mode uses an `httpOnly` + `Secure` + `SameSite=Strict` cookie set by the server after Google Sign-In — the client never reads or stores the real JWT. The `login()` callback in `AuthContext` is a no-op; both local and prod modes use `loginRedirect()` + `AuthCallbackPage`. The two-tier model (server-managed session for premium, localStorage for free-tier local mode) works as long as a real server-issued JWT is never stored in `localStorage`.

### Security: GDPR — Data Erasure on Logout

`logout()` now clears auth token, userId, profile, participant selection, slot defaults, and calls `clearAllLocalData()` + `resetLocalStore()`. A future "Delete my data" feature should additionally clear any remaining non-prefixed localStorage keys.

### Security: Block Color Allowlist

`Availability.color` is validated at the render boundary via `resolveBlockColor()` in `grid-config.ts`. Only colors from `ALLOWED_BLOCK_COLORS` (the same set as `BLOCK_COLOR_PALETTE`) are applied to inline styles; unrecognized values fall back to theme defaults and log a console.info. This prevents CSS injection from crafted localStorage or API data.

### Navigation Must Notify React

`history.pushState` alone does not trigger React re-renders. React Router's `useNavigate()` handles this internally by updating its internal state, which propagates through the component tree. Never call `pushState`/`replaceState` directly for in-app navigation.

### Never Use `window.location.reload()` for In-App Navigation

Auth state survives in React context; URL changes propagate through the router. Calling `window.location.reload()` destroys the entire React tree, losing all in-memory state (mock-mode data, participant selection, scroll position). All post-login and post-accept flows now use `navigate(target, { replace: true })`.

### Keep Loaders Thin When You Have an Existing Data Layer

Route loaders in Meridian are used only for auth gating and workspace resolution. All data fetching (availability, members, heatmap) stays in the existing hooks + context pattern. This preserves the interface-driven API architecture (interface → resolver → mock/local/prod) and avoids duplicating data-fetching logic in loaders.

---

## How to Run

```bash
cd meridian
npm install
npm run dev          # Development server (VITE_API_MODE=local by default)
npx tsc --noEmit -p tsconfig.app.json  # Type-check (must target app config)
npx vite build       # Production build
```

Environment: `VITE_API_MODE=local` (default, shows login page) or `VITE_API_MODE=prod` (real backend).
