# Staging / Cloud Run productive flag matrix

Companion to [`firestore-collections.md`](../../app/backend/docs/firestore-collections.md)
and ADR 0017. Use with `APP_ENV=staging` while the frontend still depends on
`DEMO_AUTH_ENABLED`. Reflects the live `bankai-backend` cutover (control plane +
JEV), not the pre-cutover baseline posture.

## Injected by Terraform (do not duplicate in tfvars)

| Flag / wiring | Source |
| --- | --- |
| `GCS_GRAPH_BUCKET` | `runtime` KG bucket |
| `GCS_UPLOAD_BUCKET` | `state` uploads bucket |
| `GCS_UPLOAD_PREFIX` | fixed `conversation-uploads/` |
| `FIRESTORE_ENABLED` | `true` when upload bucket wired |
| `GCS_ENABLED` | `true` when upload bucket wired |
| `SESSION_STORE_ENABLED` | `true` when Memorystore wired |
| `KV_URL` / `KV_PROVIDER` / `KV_TLS` | Memorystore host (`redis://`, TLS off in VPC) |
| Serverless VPC Access connector | `state` → `vpc_connector_id` on Cloud Run (`PRIVATE_RANGES_ONLY`); required for Memorystore reachability |

**Ownership:** Terraform owns env vars, VPC connector, IAM, and buckets. CI owns
only the container **image digest** (see [image-digests.md](image-digests.md)).
Do not set `GCS_UPLOAD_*`, `FIRESTORE_*`, or `KV_*` in `backend_environment`
tfvars — they are merged from `state`.

## Set in `backend_environment` (tfvars / CI)

| Flag | Staging value |
| --- | --- |
| `APP_ENV` | `staging` |
| `DEMO_AUTH_ENABLED` | `true` (coexists with Firebase Auth; forbidden in prod) |
| `REALTIME_ENABLED` | `true` (needs `CORS_ALLOWED_ORIGINS`) |
| `CHAT_ENABLED` | `true` |
| `CHAT_PIPELINE` | `control_plane` |
| `AGENTIC_CHAT_ENABLED` | `true` |
| `BASELINE_CHAT_ENABLED` | `false` |
| `JEV_ENABLED` | `true` (`JEV_BASE_URL=https://api.typesafe.ai`, secret `bankai-JEV_API_KEY`) |
| `VERTEX_AI_ENABLED` | `true` (`VERTEX_AI_PROJECT_ID` / `LOCATION` / `MODEL`) |
| `MODEL_ARMOR_ENABLED` | `true` (`bankai-guardrail`) |
| `FIREBASE_AUTH_ENABLED` | `true` |
| `BIGQUERY_ENABLED` | `true` (`GOOGLE_CLOUD_*`, `BIGQUERY_DATASET`, catalog paths) |
| `STRUCTURED_CATALOG_PATH` | `config/structured-catalog.json` (staging catalog; keep example only for fixtures) |
| `KG_RAG_LOCAL_ENABLED` | `false` (GCS graph path; tenant `demo-bankai`) |
| `GCS_GRAPH_TENANT_ID` | `demo-bankai` |
| `GCS_GRAPH_ARTIFACT_PREFIX` | empty unless publish used a prefix |
| `LLM_CACHE_ENABLED` | `false` — control plane does not consume LLM cache; leave off |
| `OTEL_ENABLED` / `LANGFUSE_ENABLED` | `false` — live telemetry only emits for `CHAT_PIPELINE=baseline` |
| `BIGQUERY_EVAL_DATASET` / `BIGQUERY_EVAL_TABLE` | Optional; baseline-only row persistence. Must differ from `BIGQUERY_DATASET` (`SVC-CORE-9021`) |

## Secrets (Secret Manager only — never Git)

Terraform injects `backend_secret_environment` as references only:
`NAME => { secret, version }`, with `latest` as the default version. It rejects
a name duplicated in `backend_environment` and grants the backend account
access only to each referenced secret. Any manually added service environment
entry must be declared here before the next apply; see
[live-telemetry-handoff.md](live-telemetry-handoff.md).

| Secret | Required when |
| --- | --- |
| `SERVICE_TOKEN` | `APP_ENV` is staging or prod |
| `PRIVATE_DATA_ENCRYPTION_KEY` | `SESSION_STORE_ENABLED=true` (32-byte key, base64url) |
| `DEMO_ACTOR_HMAC_KEY` | `DEMO_AUTH_ENABLED=true` with `BIGQUERY_ENABLED=true` (`SVC-CORE-9009`) |
| `JEV_API_KEY` | `JEV_ENABLED=true` (secret `bankai-JEV_API_KEY`) |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | `OTEL_ENABLED=true` (Langfuse Cloud US only; unused under control_plane) |
| `TELEMETRY_CORRELATOR_KEY` | `OTEL_ENABLED=true` (16+ characters; never a plain env var) |

Hand-added env and secrets are removed by the next apply unless declared.

## What still limits product (not flags)

| Limit | Notes |
| --- | --- |
| HITL approval/workflow stores | Durable Firestore adapters when `FIRESTORE_ENABLED`; otherwise in-memory (lost on redeploy) |
| Realtime fan-out | Firestore-backed publisher when `FIRESTORE_ENABLED` so multi-instance WS receives `hitl.*` |
| Escalation tool | Still `mock_escalation` by design (ADR 0007 demo effect) |
| LLM cache / OTEL / eval dataset | Irrelevant for agentic quality while pipeline is `control_plane` |

## LLM cache notes

Same Memorystore as sessions (`llm:resp:v1:` namespace). Do not enable without
`KV_URL`. Does not create a second cluster. Checkpoints stay in Firestore.
Off by default; enabling does **not** cache control-plane Vertex replies without
additional wiring.

## Images / CI

- Digests only in Cloud Run: see [image-digests.md](image-digests.md).
- GitHub Actions publishes to Artifact Registry and may update service/job
  **image only**; it must never `--clear-env-vars` / `--set-env-vars` that
  overwrite Terraform-injected `GCS_UPLOAD_*`, `FIRESTORE_*`, or `KV_*`.
  It does **not** `terraform apply`. WIF: [github-wif.md](github-wif.md).
- Local vs cloud stores: [state-bootstrap.md](state-bootstrap.md).

## Agentic / control plane (cutover autorizado)

`AGENTIC_CHAT_ENABLED=true` con `CHAT_PIPELINE=control_plane` y
`BASELINE_CHAT_ENABLED=false`. JEV activo (`JEV_ENABLED=true`,
`JEV_BASE_URL=https://api.typesafe.ai`, secret `bankai-JEV_API_KEY`) alimenta
señal primaria y structured/KG selectors — no hay fallback heurístico como
postura staging. En staging puede coexistir `DEMO_AUTH_ENABLED=true` + Firebase
Auth. En prod, demo auth sigue prohibido.

### KG selector boot (verificado 2026-10-06)

- Artefacto: `gs://factored-hackathon-bankai-kg-1718d635/demo-bankai/current.json`
  apunta a `graph-20261005-cur` (manifest + msgpack + operation catalog).
- Flags live: `JEV_ENABLED` + `VERTEX_AI_ENABLED` + `GCS_GRAPH_BUCKET` (prefijo vacío).
- Arranques recientes del servicio llegan a `Server listening` tras el cutover.
- El boot del selector ya no traga errores en silencio: emite
  `knowledge_graph_selector_ready` o `knowledge_graph_selector_unavailable`
  (reason) en logs de Cloud Run.

## Control plane / HITL

Staging cutover: pipeline `control_plane` + agentic. Model Armor
(`bankai-guardrail`) y Firebase Auth verify están activos. Frases como
“quiero hablar con un humano” deben emitir `pending_approval` / `hitl.created`.
Con `FIRESTORE_ENABLED`, approvals/workflows y fan-out realtime son durables
entre instancias; el efecto de escalation sigue siendo mock.
