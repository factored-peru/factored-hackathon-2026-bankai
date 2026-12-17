# Estado P0 reconciliado — 2026-10-06 (post mutaciones GCP)

Documento operativo de reconciliación. No sustituye ADR ni convierte
`planning/to-adopt/` en norma. Complementa
[`task-status-gcp-20261005.md`](task-status-gcp-20261005.md) tras apply
autorizado de correlador / Model Armor / seed / Job.

## Snapshot

| Campo | Valor |
| --- | --- |
| Git HEAD | `5d9497a` (docs de evidencia en este cambio) |
| Staging chat | Sigue `CHAT_PIPELINE=baseline`, `AGENTIC_CHAT_ENABLED=false`, `DEMO_AUTH_ENABLED=true` |
| Correlador | Secret Manager `bankai-TELEMETRY_CORRELATOR_KEY` (ya no env plano) |
| Model Armor | Template `bankai-guardrail`; `MODEL_ARMOR_ENABLED=true`; smoke 5/5 PASS |
| Seed Firestore | `--execute --fixture` → 2 profiles + 1 binding (`demo-bankai`) |
| Job pipeline | Ejecución `bankai-pipeline-8qsf7` (prepare dry-run canonical) |
| Control plane DoD live | **No cerrado** — cutover bloqueado por ausencia Firebase Auth verify |

## Cerrado con DoD GCP (2026-10-06)

| ID | Evidencia |
| --- | --- |
| P0-33 | Correlador en SM; OTel/Langfuse código listo; flags OTEL/Langfuse off (opt-in) |
| P0-34 | Template listado + `bun run model-armor:smoke` 5/5; env Cloud Run cableado |
| P0-36 | Import BQ eval + terraform apply (secrets/IAM/evaluation writer/Model Armor env) |
| P0-37 | Job observado `bankai-pipeline-8qsf7`; TF runtime reconciliado |

## Sigue abierto (sin frontend / sin TF ADR 0020)

| Grupo | IDs | Motivo |
| --- | --- | --- |
| Frontend / Auth | P0-16–20, 22 (cierre), 38 | Sin App Hosting; Firebase ID token E2E; backend sin `firebase-admin` |
| Agentic cutover | P0-23–26, 29 | Exige agentic + `DEMO_AUTH=false` + Firebase verify |
| Ingesta ADR 0020 | P0-41–43, 49 | Cadena STS/Eventarc/Tasks no está en `.tf` |
| E2E integrado | P0-39 | Preferible staging control_plane + Playwright/k6 |

## Smoke staging post-apply

- `GET /v1/health/live` → 200
- `GET /v1/health/ready` → 200 (`session=ready`)
- `POST /v1/demo/sessions` (actor BQ recomendado) → 201; `GET /v1/me` → 200
- `TELEMETRY_CORRELATOR_KEY` = secretKeyRef (no plain)

## Secuencia restante

1. Firebase Auth verify en backend + smoke Harumi (fuera de esta pasada).
2. Cutover `control_plane` / agentic vía tfvars (ver
   [`handoffs/agentic-control-plane-cutover.md`](handoffs/agentic-control-plane-cutover.md)).
3. Implementar `.tf` ADR 0020 + apply autorizado.
4. E2E P0-39 en entorno integrado.
