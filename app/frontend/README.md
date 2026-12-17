# Frontend

Experiencia web cliente y backoffice. Decisión normativa:
`../../docs/adr/0021-frontend-app-hosting-delivery.md`. Auth:
`../../docs/adr/0006-production-authentication-authorization.md`.
Realtime: `../../docs/adr/0022-realtime-conversation-demo-integration.md`.
Handoff smoke: `../../docs/handoffs/frontend-auth-smoke-p0-16-22-38.md`.

- Runtime: Next.js 15.5 (parche CVE; ADR 0021 pedía 15.2), React, TypeScript,
  Tailwind CSS, Bun.
- Identidad: Firebase Auth obtiene el ID token; el frontend lo
  entrega **una vez** en `POST /v1/sessions`. El backend verifica y emite cookie
  de sesión opaca. Las llamadas siguientes usan `credentials: "include"`.
- Hosting: Firebase App Hosting (`apphosting.yaml`). No Vercel.

El frontend no consulta BigQuery, GCS, Firestore ni Valkey. Solo consume la API
de `app/backend/`.

## Guía de invocación

Ejecuta desde `app/frontend/`.

| Objetivo | Comando | Condición |
| --- | --- | --- |
| Instalar | `bun install --frozen-lockfile` | Lockfile versionado |
| Desarrollo | `bun run dev` | Puerto **3001**; backend en `:3000` o Cloud Run |
| Build | `bun run build` | Vars públicas validadas |
| Servir build | `bun run start` | Tras `build` |

Copia `.env.example` → `.env.local` (gitignored). En local, deja
`NEXT_PUBLIC_API_BASE` vacío para el rewrite `/backend` → `BACKEND_ORIGIN`.

Entrada: `/` → Cliente (`/chat`) o Backoffice (`/backoffice`). Un modal exige
elegir Español o Português (Brasil) antes de iniciar; la preferencia se envía
al crear la sesión y puede cambiarse desde la cabecera. AuthGate usa solo
Firebase Auth. Para el flujo de pruebas se conservan los prefills configurables
de las cuentas de demostración; no sustituyen la autorización durable del backend.

Una cuenta autenticada requiere un `user_profile` activo, asignado por backend
con tenant, rol y capabilities. No se exponen ni configuran secretos en el
navegador.

## Limitaciones conocidas (no inventar APIs)

- El backoffice muestra sólo conversación y trazabilidad saneada; no es un CRM
  ni expone perfiles o identificadores bancarios.
- Historial in-memory se pierde si el proceso backend reinicia sin stores
  productivos.
- `frontend/atiende/` es un build `.next` obsoleto; **no** desplegar desde ahí.

## Contrato de integración

Specs: `../backend/specs/openapi.json`, `asyncapi.json`.

1. Firebase: sign-in → ID token + locale → `POST /v1/sessions` → cookie → WS.
2. Ante cierre WS: reconectar + `GET /v1/conversations/{threadId}`.
3. HITL: `POST /v1/approvals/{approvalId}/decisions` con el `approvalId` del evento.
4. Origen del frontend allowlisted en `CORS_ALLOWED_ORIGINS` del backend.
