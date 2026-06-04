# DynamoDB Stream Processors

Lambda functions that subscribe to the `MeridianTable` stream (NEW_AND_OLD_IMAGES) and maintain **derived/denormalized data**. They live in `PlatformStack` because they require a direct reference to the Table construct (for `DynamoEventSource` + `grantReadWriteData`).

## Why Stream-Driven Denormalization?

DynamoDB cannot do server-side joins or aggregates. To keep reads cheap (single `GetItem` / `Query`), some attributes are duplicated across records and kept in sync via stream processors. Each processor owns one derived attribute on one entity type.

## Inventory

| Processor | Triggered By | Writes To | Maintains | File |
|---|---|---|---|---|
| `MembershipCounter` | `WorkspaceMemberRecord` INSERT/MODIFY/REMOVE | `WorkspaceRecord.memberCount` | Count of `status='active'` members per workspace | [`membership-counter.ts`](./membership-counter.ts) |
| `MemberProfileSync` | `WorkspaceMemberRecord` INSERT/MODIFY/REMOVE | `UserProfileRecord.availableWorkspaces` | List of workspaces a user belongs to (for `GET /api/me`) | [`member-profile-sync.ts`](./member-profile-sync.ts) |

## Stream Configuration

Both processors share the same event source config in [`platform-stack.ts`](../platform-stack.ts):

```ts
{
  startingPosition: StartingPosition.TRIM_HORIZON,
  batchSize: 25,
  retryAttempts: 3,
  filters: memberStreamFilter,
}
```

`memberStreamFilter` is `dynamodb.Keys.PK exists` — intentionally broad because:

- DynamoDB stream filtering does **not** support `contains` for string patterns
- Our PKs are tenant-prefixed (`{tenantId}#WorkspaceMemberRecord#{wsId}`), so `prefix` filters are not useful

Application-level filtering is done in each processor via `isMemberRecord()` which checks `pk?.includes('#WorkspaceMemberRecord#')`.

## Loop Safety Contract

**Critical invariant**: A stream processor must never write to the same entity type that triggers it. Otherwise it will trigger itself, recurse, and burn money.

| Processor | Reads (trigger) | Writes (effect) | Same type? |
|---|---|---|---|
| `MembershipCounter` | `WorkspaceMemberRecord` | `WorkspaceRecord` | No — safe |
| `MemberProfileSync` | `WorkspaceMemberRecord` | `UserProfileRecord` | No — safe |

The `isMemberRecord()` guard at the top of each processor enforces this — even when the processor's own write triggers a new stream event, the PK won't contain `#WorkspaceMemberRecord#` and the record is skipped.

**Required header comment** on every processor file:

```ts
/**
 * Foo — DynamoDB Stream Processor
 *
 * Maintains <derived attr> on <entity type>.
 *
 * LOOP SAFETY: This processor writes to <X>. The <guard fn>() guard only
 * passes records whose PK contains <pattern>, so writes to <X> will never
 * be re-processed by this handler.
 */
```

## Idempotency & Retry Semantics

- DynamoDB streams provide **at-least-once** delivery — the same record can be processed multiple times. All processor writes must be idempotent.
- `MembershipCounter` uses `ADD record_data.memberCount :delta` (atomic counter). On retry, this is **not** idempotent — the count would drift. Acceptable risk for now: retries are rare and `memberCount` is recomputable from a scan if needed.
- `MemberProfileSync` does a Get-Filter-Put pattern (`SET availableWorkspaces = :updated`). Read-then-write is naturally idempotent because the input list is reapplied; concurrent writes from rapid status changes can race but the eventual state matches the latest stream event.
- A processor failure throws, which causes the batch to retry up to 3 times. After that, records are dropped (no DLQ configured — TD).

## Adding a New Stream Processor

1. **Decide on a guard.** Pick a unique substring in the trigger entity's PK (`#YourRecord#`) and write `isYourRecord()`.
2. **Decide on writes.** Pick a different entity type to write to. Document this in the file header (`LOOP SAFETY:` block above).
3. **Use the doc-client (`@aws-sdk/lib-dynamodb`)** so attribute marshalling matches the rest of the codebase.
4. **Make writes idempotent** where possible. If you need atomic counters, document the retry caveat.
5. **Wire it up in `platform-stack.ts`**:

   ```ts
   const myProcessor = new NodejsFunction(this, 'MyProcessor', {
     entry: path.join(__dirname, 'stream-processors', 'my-processor.ts'),
     handler: 'handler',
     runtime: Runtime.NODEJS_20_X,
     environment: { TABLE_NAME: table.tableName },
     bundling: {
       format: OutputFormat.ESM,
       minify: true,
       sourceMap: true,
       externalModules: ['@aws-sdk/*'],
     },
   });
   table.grantReadWriteData(myProcessor);
   myProcessor.addEventSource(new DynamoEventSource(table, {
     startingPosition: StartingPosition.TRIM_HORIZON,
     batchSize: 25,
     retryAttempts: 3,
     filters: memberStreamFilter,  // or write a new filter
   }));
   ```

6. **Update `infra/README.md`** stack inventory and this README's processor inventory table.

## Anti-Patterns

- ❌ **Writing to the trigger entity type** without a guard. Will recurse infinitely.
- ❌ **Reading from the same record you're processing** (use `record.dynamodb.NewImage` directly, don't re-Get).
- ❌ **Throwing on a "missing related record" condition** when stream events can arrive out of order. Log and return so the batch advances. (See `MemberProfileSync.addWorkspaceToProfile` — it `console.error`s and returns when the WorkspaceRecord isn't found.)
- ❌ **Importing from `backend/`**. Stream processors are deployed as part of `infra/` and bundle their own copies — they do not share code with handlers.
- ❌ **Using `@aws-sdk/client-dynamodb` raw `AttributeValue` writes** when you can use `@aws-sdk/lib-dynamodb` document client. Stick to one mapping convention.
