# Handoff — Frontend / Auth smoke (P0-16–20, P0-22, P0-38)

Propósito: **desbloquear** el cierre de Auth backend (P0-22) y despliegue
frontend (P0-38) entregando el contrato que Harumi debe satisfacer. No sustituye
ADR 0021 ni crea el scaffold Next.js (propiedad de `app/frontend/`).

## Estado 2026-10-06

| ID | Estado | Notas |
| --- | --- | --- |
| P0-16–20 | DONE (scaffold + UI) | `app/frontend/` con Next 15.5.27, Cliente/Backoffice, demo+Firebase |
| P0-22 | PARCIAL | `FIREBASE_AUTH_ENABLED` en Cloud Run + verifier; seed users Firebase listo |
| P0-38 | DONE (App Hosting) | `https://bankai-frontend--factored-hackathon.us-central1.hosted.app` |

Staging: CORS incluye App Hosting; cookie sesión `SameSite=None; Secure` en staging.
Demo actors en Cloud Run usan IDs cohort (no literales `demo-customer-1`); el
frontend resuelve el actor recomendado vía `GET /v1/demo/actors`.

## Smoke externo (cierra interfaz Ricardo ↔ Harumi)

Marcar listo cuando pasen en staging/local integrado:

- [x] Health API 200 desde origen frontend.
- [x] Login demo **o** Firebase demo cliente/operador (local Firebase OK; staging demo con actor resuelto).
- [ ] Apertura de chat/WS autenticado; snapshot + evento incremental (validar en UI).
- [x] Rechazo cross-origin y fallo cerrado sin token.
- [ ] Superficie operador ve `hitl.created` / `backoffice.alert` cuando el
      control plane emite escalamiento (tras cutover o fixture).
- [ ] Operador decide con el `approvalId` del evento; chat cliente sale de
      `pending_approval` (approve → `completed`, reject → `denied`).

App Hosting: backend `bankai-frontend` desplegado. Redeploy:
`firebase deploy --only apphosting --project factored-hackathon --force`.

## Contrato mínimo (backend)

Specs: `app/backend/specs/openapi.json`, `asyncapi.json`.

1. Origen HTTPS del frontend allowlisted en `CORS_ALLOWED_ORIGINS`.
2. Solo vars públicas (`NEXT_PUBLIC_*`): API/WSS URL, config Firebase pública.
3. Auth: Firebase ID token → `POST /v1/sessions` → cookie; demo:
   `GET /v1/demo/actors` → `POST /v1/demo/sessions` → `GET /v1/me` → WS.
4. Ante cierre WS: reconectar + `GET /v1/conversations/{threadId}`.
5. HITL: `POST /v1/approvals/{approvalId}/decisions` con el `approvalId` del evento.

## Qué no hacer desde otras capas

- No Vercel ni Hosting clásico ad-hoc (ADR 0021: solo App Hosting).
- No habilitar `AGENTIC_CHAT_ENABLED` sólo para “probar UI”.
- No mapear approve UI a ids de dispute-case cuando el pending viene del chat.
