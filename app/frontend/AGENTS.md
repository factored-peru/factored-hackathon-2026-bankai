# AGENTS

- Lee `README.md` (Guía de invocación) antes de crear o ejecutar el frontend.
- Stack: Next.js 15.2, React, TypeScript estricto, Tailwind CSS, Bun.
- Firebase Auth solo obtiene identidad; autorización y datos se verifican en el
  backend. El ID token va a `POST /v1/sessions`, no a cada llamada de chat.
- No expongas secretos en `NEXT_PUBLIC_*`.
- Mantén separadas las superficies cliente (`/chat`) y operador (`/backoffice`).
- Entrega: Firebase App Hosting (`apphosting.yaml`). No Vercel ni Hosting clásico
  ad-hoc.
- Comandos disponibles: `bun install --frozen-lockfile`, `bun run dev|build|start`.
