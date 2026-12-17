# Firestore collections (durable app state)

Normative layout for sessions/users/interactivity. Sessions themselves live in
Valkey (ADR 0005 / 0017), not Firestore.

## Collections

### `conversation_snapshots`

| Field | Notes |
| --- | --- |
| Doc id | `threadId` |
| `tenantId`, `ownerUserId`, `revision` | Optimistic concurrency on `save` |
| `messages[]` | Sanitized only — no raw prompts/PII |
| `trace.{traceId,status,reasonCode,decisionId,workflowId,approvalId,updatedAt}` | Run metadata |

**Composite index (list):** `tenantId` ASC, `ownerUserId` ASC, `trace.updatedAt` DESC.
Declared in repo-root [`firestore.indexes.json`](../../../firestore.indexes.json)
(and mirrored in Terraform `modules/state`). Deploy indexes without TF apply via
Firebase CLI or `gcloud firestore indexes composite create` — see
[`deploy/docs/state-bootstrap.md`](../../../deploy/docs/state-bootstrap.md).

### `conversation_attachments`

| Field | Notes |
| --- | --- |
| Doc id | `attachmentId` |
| Safe | `attachmentId`, `kind`, `mediaType`, `status` |
| Private | `ownerUserId`, `tenantId`, `objectName`, `byteSize` |

Binary bytes live in GCS (`GCS_UPLOAD_BUCKET` / prefix). Never over WebSocket.

### `customer_identity_bindings`

| Field | Notes |
| --- | --- |
| Doc id | `sha256(tenantId + '\\0' + userId)` |
| `tenantId`, `userId`, `customerId` | Server-side banking link |
| `status` | Must be `"active"` |
| `version` | Binding version string |

### `user_profiles`

| Field | Notes |
| --- | --- |
| Doc id | Same hash as bindings |
| `roles[]`, `capabilities[]` | Prefer over demo actor directory when `status=active` |
| `status` | `active` \| `revoked` |
| `displayLabel` | Optional |
| `updatedAt` | ISO timestamp |

### `workflow_proposals`

| Field | Notes |
| --- | --- |
| Doc id | `workflowId` |
| Body | Full `ActionProposal` (identity, call, actionHash, policy, decisionState, status) |

### `hitl_approvals`

| Field | Notes |
| --- | --- |
| Doc id | `approvalId` |
| Body | Full `Approval`; `decide` / `consume` are single-doc Firestore transactions (CAS) |

### `workflow_clarifications`

| Field | Notes |
| --- | --- |
| Doc id | `clarificationId` |
| Body | Full workflow `Clarification` (HITL path). Distinct from Valkey `PendingClarificationStore` used for missing Structured params. |

### `conversation_realtime_events`

| Field | Notes |
| --- | --- |
| Doc id | Auto-id |
| `tenantId`, `eventId`, `createdAt`, `expireAt` | Fan-out metadata |
| `event` | Sanitized `WebsocketServerEvent` (`hitl.created`, snapshots, …) |

**Composite index:** `tenantId` ASC, `createdAt` ASC (for multi-instance `onSnapshot` fan-out).
Declared in [`firestore.indexes.json`](../../../firestore.indexes.json). Prefer a Firestore TTL policy on `expireAt` in ops.

When `FIRESTORE_ENABLED` (+ GCS upload bucket), `createProductiveDataStores` wires
Firestore HITL stores and `FirestoreConversationEventPublisher`. Without those
flags, control plane keeps process-local Maps / in-memory publisher.

### Demo identity seed

Seed script (owner layer: `app/backend/`):

```bash
bun run seed:firestore-demo-identity          # --dry-run (default)
bun run seed:firestore-demo-identity -- --execute --fixture
bun run seed:firestore-demo-identity -- --execute --from-bigquery
```

- Writes allowlisted roles/capabilities into `user_profiles` and optional
  `customer_identity_bindings` for demo actors (`demo-bankai` tenant).
- `--dry-run` is the CI default; never logs customer IDs / PII.
- `--execute` requires ADC + explicit authorization (local or
  `workflow_dispatch` “Seed Firestore demo identity”).
- Fixture mode uses synthetic customer ids; BigQuery mode uses the same HMAC
  cohort as `BigQueryDemoActorDirectory` without printing source values.

### Verificación ADC (2026-10-05)

Comprobado con Application Default Credentials contra
`projects/factored-hackathon/databases/(default)` (`FIRESTORE_NATIVE`,
`us-central1`):

| Chequeo | Resultado |
| --- | --- |
| Seed `user_profiles` | 2 docs activos (`demo-customer-1`, `demo-backoffice-1`) |
| Seed `customer_identity_bindings` | 1 binding activo (customer) |
| Colección `conversation_snapshots` | Legible (muestras presentes) |
| Índice list (`tenantId` + `ownerUserId` + `trace.updatedAt`) | `READY`; query indexada OK |
| Seed dry-run local | `bun run seed:firestore-demo-identity` → plan fixture sin GCP |

No hace falta “levantar App” ni emulador para Firestore: el backend usa ADC +
`FIRESTORE_ENABLED`. **Firebase App Hosting** / scaffold Next bajo
`app/frontend/` siguen ausentes (ADR 0021); `frontend/atiende` es build `.next`
sin fuente y no sustituye App Hosting.

### `pipeline_leases` (offline pipeline)

Owned by `data-ingestion-and-processing`; not read by the chat path.

## Runtime flags

| Mode | Flags |
| --- | --- |
| Demo in-memory (default) | `DEMO_AUTH_ENABLED=true`, Firestore/GCS/Valkey off |
| Productive local/GCP | `FIRESTORE_ENABLED` + `GCS_ENABLED` + `GCS_UPLOAD_BUCKET` (conversaciones, adjuntos, `user_profiles`, bindings) y/o `SESSION_STORE_ENABLED` + `KV_URL` + `PRIVATE_DATA_ENCRYPTION_KEY` (sesiones Valkey) |

Staging Cloud Run matrix (Terraform injects most productive flags):
[`deploy/docs/staging-flag-matrix.md`](../../../deploy/docs/staging-flag-matrix.md).

Process-local LRU wraps SessionStore.get, conversation get, identity resolve, and BigQuery demo cohort — never inside the LangGraph control plane.
