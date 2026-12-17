# Handoff — Cutover agentic / control_plane (P0-23–26, P0-29, P0-34)

Propósito: checklist de cutover. Matriz:
[`../deploy/docs/staging-flag-matrix.md`](../../deploy/docs/staging-flag-matrix.md).

## Estado 2026-10-06 (cutover staging)

| ID | Hoja | Repo | Staging |
| --- | --- | --- | --- |
| P0-23 | IN PROGRESS → cutover | StateGraph + runner + HITL bridge | `CHAT_PIPELINE=control_plane`, `AGENTIC_CHAT_ENABLED=true` |
| P0-24/25/26/29 | IN PROGRESS | Rails/JEV/policy/output en código y tests | Agentic on; JEV opcional (heurístico HITL) |
| P0-34 | COMPLETED | Smoke `model-armor:smoke` PASS | Template `bankai-guardrail` cableado |

## Flags aplicados

- `AGENTIC_CHAT_ENABLED=true`
- `CHAT_PIPELINE=control_plane`
- `BASELINE_CHAT_ENABLED=false`
- `DEMO_AUTH_ENABLED=true` (permitido en staging con Firebase; prod sigue prohibido)
- `FIREBASE_AUTH_ENABLED=true`
- `JEV_ENABLED=false` → signal = `HeuristicHitlDecisionSignalProvider`

## Smoke esperado

1. Login Firebase cliente → WS `chat.send`.
2. Consulta segura → `assistant.completed`.
3. “Quiero hablar con un humano” / fraude → `pending_approval` + `hitl.created` / `backoffice.alert`.
4. Operador Firebase → `POST /v1/approvals/{approvalId}/decisions` → thread `completed` / `denied`.

## Anti-patrones

- Activar agentic sin Model Armor / Vertex / BigQuery / Firestore / sessions.
- Volver a `baseline` sin documentar la matriz.
- `DEMO_AUTH_ENABLED=true` en `APP_ENV=prod`.
