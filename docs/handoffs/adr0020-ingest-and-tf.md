# Handoff — Ingesta ADR 0020 + Terraform / correlador (P0-33, 36, 37, 41–43, 49)

Propósito: backlog operativo de infra/datos restante. **No** ejecuta
`terraform apply`, jobs cloud ni transferencias S3 por sí mismo.

## Estado 2026-10-06 (post mutaciones GCP autorizadas)

| ID | Hoja | Lectura reconciliada |
| --- | --- | --- |
| P0-33 | COMPLETED | Correlador en Secret Manager (`bankai-TELEMETRY_CORRELATOR_KEY`); Cloud Run ya no usa env plano. OTEL/Langfuse siguen `false` (opt-in). Código OTel/Langfuse/BQ eval listo. |
| P0-36 | COMPLETED | Import `bankai_evaluation` + `evaluation_results`; apply TF: secret accessors, evaluation writer role, Model Armor env. VPC/Valkey/IAM previos vivos. |
| P0-37 | COMPLETED | Job `bankai-pipeline` ejecución observada `bankai-pipeline-8qsf7` (`--stage prepare --dry-run --canonical-prepare`). TF runtime reconciliado. Cadena ADR 0020 STS/Eventarc sigue abierta en P0-41–43/49. |
| P0-41 | PENDING | STS S3→GCS no desplegado (sin `.tf` de cadena) |
| P0-42 | PENDING | Load GCS→`raw` administrado abierto |
| P0-43 | PENDING (hoja) | **Nota:** `stg`/`aux`/`cur` ya materializados por Fase 2 canónica; abierto = camino administrado raw→cur |
| P0-49 | IN PROGRESS | Idempotencia local; falta Eventarc→Tasks→worker→BQ |

Datos vivos: `prepare-20261005-canonical`, `graph-20261005-cur`. `raw` sólo
`branches` + `complaints`.

## Checklist correlador + TF

Seguir [`../../deploy/docs/live-telemetry-handoff.md`](../../deploy/docs/live-telemetry-handoff.md):

- [x] Crear/rotar `TELEMETRY_CORRELATOR_KEY` en Secret Manager (nunca env plano).
- [x] Declarar `backend_secret_environment` completo en tfvars fuera de Git.
- [x] Importar dataset/tabla `bankai_evaluation` si ya existen.
- [x] `terraform plan` sin destrucciones no intencionales de env/secretos.
- [x] Apply **sólo** con tarea/autorización explícita (2026-10-06).

## Checklist ADR 0020 (sin tocar `cur`/KG)

- [ ] STS agentless no destructivo → `gs://…/raw/`.
- [ ] Eventarc `object.finalized` → Cloud Tasks OIDC.
- [ ] Worker: validated → `verified/` → BigQuery `ingestion_ledger` + load `raw_*`.
- [ ] Idempotencia `source_system + hash + generation`.
- [x] Lease Firestore para serializar refresh/KDD/publish (ya usado en publish KG).
- [x] Ejecución observada del Job `bankai-pipeline` (`bankai-pipeline-8qsf7`).

## Qué no hacer

- Borrar o recrear `cur` / `graph-20261005-cur` al cablear raw.
- Sustituir STS/Eventarc por scripts one-off desde el backend.
- Marcar P0-41–43 COMPLETED sin cadena administrada desplegada.
