/**
 * Legacy aggregate types — removed during entity isolation.
 *
 * TenantData, WorkspaceData, and MemberEntry are no longer used.
 * Entities are now stored independently in MockStore / LocalStore
 * and joined at the API layer to produce derived read models.
 */
