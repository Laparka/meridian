# Save Guard Pattern — Protecting Optimistic UI from Rapid Mutations over REST

## The Problem

Interactive UIs — drag-and-drop schedulers, kanban boards, drawing tools — let users reposition elements with sub-second gestures. Each pointer-up produces a mutation (typically a PATCH or PUT). When the underlying transport is a plain REST API, three race conditions emerge:

1. **Out-of-order arrival.** Two PATCHes for the same resource, fired 200ms apart, may arrive at the server in reverse order due to network jitter. The server persists the stale one last.

2. **Stale poll overwrite.** Many apps poll for fresh data on a timer (e.g. every 5 seconds). A poll response that left the server *before* the latest PATCH can overwrite the optimistic UI state, visually "snapping" the element back to its old position.

3. **Snapshot corruption.** Optimistic update libraries typically snapshot the pre-mutation state for rollback. If a second mutation fires before the first settles, the snapshot is overwritten — a failure in the first mutation now rolls back to the *second* mutation's optimistic state, not the original.

### Why not CRDTs or WebSockets?

These are the gold-standard solutions for collaborative real-time editing, but they carry significant cost:

- **CRDTs** (Conflict-free Replicated Data Types) require a custom data model, specialized merge logic, and often a dedicated sync layer (e.g. Yjs, Automerge). They are overkill when the editing model is single-user-at-a-time with simple CRUD semantics.
- **WebSockets** add operational complexity (load balancer affinity, reconnection logic, heartbeats, message ordering). For apps that already have a working REST API, adding a WebSocket layer just for mutation safety is disproportionate.

The pattern described here solves the single-user rapid-mutation problem **entirely within the existing REST architecture**, with no server-side changes required.

---

## The Solution: Decorator / Middleware on the API Interface

### Core Idea

Insert a **transparent decorator** between the API interface and its concrete implementation. The decorator intercepts mutation calls to add safety behavior. All read methods and the interface contract pass through unchanged.

```
Resolver → SaveGuardDecorator(ConcreteApi) → Consumer hooks/components
```

This is the classic **GoF Decorator pattern** applied at the service boundary. In frontend terms, it functions as middleware — it wraps the transport layer without the consumer or the implementation knowing.

### Techniques Composed Inside the Decorator

#### 1. Trailing Debounce per Resource ID

Each `update(id, patch)` call resets a short timer (e.g. 400ms) keyed by `id`. Only when the timer fires does the actual network request go out. Rapid move-release-move-release collapses into a single PATCH carrying the final position.

```
Pointer-up #1 (pos A)  →  timer starts (400ms)
Pointer-up #2 (pos B)  →  timer #1 cancelled, timer #2 starts
Pointer-up #3 (pos C)  →  timer #2 cancelled, timer #3 starts
                     ... 400ms passes ...
                           PATCH fires with pos C
```

The optimistic UI update still happens on every pointer-up (instant visual feedback). Only the network call is debounced.

#### 2. AbortController for Cancel-on-Supersede

If a debounce timer fires while a previous request for the same ID is still in-flight, the decorator aborts the in-flight request before sending the new one. This prevents out-of-order arrival at the server.

```typescript
const controller = new AbortController();
abortControllers.set(id, controller);
await innerApi.update(request, controller.signal);
```

The `AbortError` is caught silently — it is an intentional cancellation, not a failure.

#### 3. Mutation Counting + Poll Suppression

A simple counter tracks how many mutations are in-flight (including pending debounce timers). While the count is non-zero, incoming poll data is silently discarded. This prevents stale server responses from overwriting the optimistic state.

When the last mutation settles and the counter returns to zero, the decorator triggers a single **reconciliation fetch** — a fresh GET that replaces local state with the server's current truth. This ensures the client converges with the server after any burst of activity.

#### 4. Snapshot Stack for Optimistic Rollback

The companion optimistic-update hook uses a **stack of snapshots** instead of a single ref. Each `withOptimistic()` call pushes the current state onto the stack before applying its optimistic transform. On success, the snapshot is popped and discarded. On failure, the snapshot is popped and restored via `setState`. This ensures correct rollback even when mutations overlap.

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────┐
│  React Hooks / Components                           │
│  (useAuthorAvailability, useAvailabilityInteractions│
│   — call calendarApi.updateAvailability as before)  │
└──────────────────────┬──────────────────────────────┘
                       │  ICalendarApi interface
┌──────────────────────▼──────────────────────────────┐
│  SaveGuardCalendarApi (decorator)                   │
│  ┌────────────────────────────────────────────────┐ │
│  │ Trailing debounce (400ms per resource ID)      │ │
│  │ AbortController (cancel-on-supersede)          │ │
│  │ Mutation counter + poll suppression            │ │
│  │ Reconciliation fetch on idle                   │ │
│  └────────────────────────────────────────────────┘ │
└──────────────────────┬──────────────────────────────┘
                       │  ICalendarApi interface
┌──────────────────────▼──────────────────────────────┐
│  Concrete Implementation                            │
│  (RestCalendarApi / LocalCalendarApi / MockCalendarApi│
│   — unchanged, unaware of the decorator)            │
└─────────────────────────────────────────────────────┘
```

---

## Where This Pattern Applies

The save guard decorator is not specific to scheduling. It applies wherever:

- The UI produces mutations faster than the server round-trip time (RTT)
- The data model is single-resource CRUD (not collaborative multi-cursor)
- The transport is REST (or any request/response protocol)

### Concrete Examples

| Domain | Gesture | Mutation |
|--------|---------|----------|
| **Scheduling / Calendar** | Drag time block to new position | PATCH slot |
| **Kanban board** | Drag card between columns | PATCH card.columnId + card.order |
| **Drawing / Whiteboard** | Drag shape, resize handle | PATCH shape.x, shape.y, shape.width |
| **Spreadsheet** | Tab through cells, typing in each | PATCH cell.value (per cell) |
| **Form autosave** | Typing in a text field | PATCH form.fieldName |
| **List reordering** | Drag-to-reorder items | PATCH item.sortOrder (batch) |
| **Photo editor (layers)** | Drag layer position, adjust opacity | PATCH layer.zIndex, layer.opacity |

In every case, the decorator sits transparently between the consumer and the API client, debouncing rapid updates per resource ID, aborting superseded requests, and suppressing stale poll data.

---

## Trade-offs and Limitations

### Debounce adds persistence latency

The 400ms trailing window means the server does not receive the mutation until 400ms after the user's last gesture. For single-user editing this is imperceptible. For real-time collaborative editing where other users need to see changes immediately, this latency is unacceptable — use CRDTs or OT instead.

### Abort may waste server work

If the server has already started processing the request when the client aborts, the server work is wasted. For lightweight PATCH operations this is negligible. For expensive server-side computations triggered by a mutation, consider adding server-side idempotency keys to coalesce duplicate work.

### Single-user pattern only

This pattern assumes only one client is mutating a given resource at a time. If multiple users can edit the same resource simultaneously, the decorator prevents self-conflicts but not cross-client conflicts. For that, add server-side optimistic concurrency control (`updatedAt` / ETag in the PATCH request, 409 Conflict response on mismatch).

### No offline queue

The debounce timer fires regardless of network connectivity. If the network is down, the PATCH will fail and the optimistic update rolls back. For offline-first apps, combine this pattern with a persistent mutation queue (e.g. IndexedDB-backed) that retries on reconnection.

---

## Alternative Approaches Considered

| Approach | Why not chosen |
|----------|---------------|
| **Serial request queue** (one-at-a-time per resource) | Correct but slower — each mutation waits for the previous one to complete. Debounce + abort achieves the same ordering guarantee with lower latency. |
| **Global mutation lock** (block UI during save) | Terrible UX — the user sees a spinner on every micro-gesture. Optimistic UI is strictly better. |
| **Client-side event sourcing** | Powerful but complex — requires an event log, replay logic, and careful conflict resolution. Overkill for simple CRUD. |
| **React Query / TanStack mutation queue** | Provides built-in mutation deduplication and retry, but couples the pattern to a specific library. The decorator pattern is library-agnostic and composes with any state management. |
| **WebSocket push** | Eliminates polling entirely but requires server infrastructure changes. The decorator works within the existing REST contract. |

---

## Key Interview Talking Points

1. **Pattern recognition**: This is the GoF Decorator applied at the service interface boundary. It is composable — you can stack decorators (retry, logging, save guard) without modifying the inner implementation.

2. **Separation of concerns**: Visual responsiveness (optimistic UI, ghost slots during drag) lives in React state. Network safety (debounce, abort, poll guard) lives in the decorator. Neither layer knows about the other.

3. **Backward compatibility**: The decorator implements the same interface as the concrete API. Adding it requires a one-line change in the resolver. Removing it requires deleting that line. Zero consumer code changes.

4. **Eventual consistency**: The reconciliation fetch on idle ensures the client converges with the server after any burst of mutations, even if individual requests were aborted or reordered.

5. **Pragmatism**: CRDTs and WebSockets are the theoretically optimal solutions, but they carry infrastructure and complexity costs. For single-user CRUD over REST, the decorator achieves equivalent safety with dramatically lower complexity.
