# Meridian — REST API Contract

> **This document has been superseded.** The authoritative REST API contract is defined in [`docs/BACKEND-SYSTEM-DESIGN.md` — Section 13: REST API Contract — Reconciled](../../docs/BACKEND-SYSTEM-DESIGN.md#13-rest-api-contract--reconciled).

## Why This Was Replaced

The original contract (written before the invitation system, multi-tenant model, and team management features existed) was missing:

- **17 endpoints** (auth, invitations, team management, workspace CRUD)
- Critical fields on every data model (`recurrence`, `date`, `timezone` on Availability; `slotType`, `title`, `participantCount` on UnavailableSlot; `tenantId`, `slug`, `mode` on Workspace; `workspaceRole`, `membershipStatus`, `collaborationWindows` on TeamMember)
- Privacy rules for `Availability.type` (computed at read time, not stored)
- The `memberRanges` field on `HeatCell`
- The `POST .../unavailability/delete` pattern (composite key in body)
- Query parameters (`weekStart`, `viewerTz`) on heatmap and availability endpoints

The reconciled contract in `BACKEND-SYSTEM-DESIGN.md` Section 13 was derived from the actual `Rest*Api` TypeScript implementations and current type definitions, making it the single source of truth.

## Quick Reference

| What | Where |
|------|-------|
| Full endpoint list (32 endpoints) | [BACKEND-SYSTEM-DESIGN.md § 13](../../docs/BACKEND-SYSTEM-DESIGN.md#13-rest-api-contract--reconciled) |
| Data models (Availability, TeamMember, etc.) | [BACKEND-SYSTEM-DESIGN.md § 13 — Data Model](../../docs/BACKEND-SYSTEM-DESIGN.md#data-model-source-of-truth-meridiansrctypes) |
| Privacy rules | [BACKEND-SYSTEM-DESIGN.md § 13 — Privacy Rules](../../docs/BACKEND-SYSTEM-DESIGN.md#privacy-rules-backend-must-enforce) |
| Error response format | [BACKEND-SYSTEM-DESIGN.md § 13 — Error Response Format](../../docs/BACKEND-SYSTEM-DESIGN.md#error-response-format) |
| DynamoDB access patterns | [BACKEND-SYSTEM-DESIGN.md § 6](../../docs/BACKEND-SYSTEM-DESIGN.md#6-access-patterns) |
| Lambda handler route table | [BACKEND-SYSTEM-DESIGN.md § 7](../../docs/BACKEND-SYSTEM-DESIGN.md#7-lambda-module-map) |
