/**
 * Public API base. Local Next rewrites `/backend/*` → BACKEND_ORIGIN.
 * On App Hosting set NEXT_PUBLIC_API_BASE to the Cloud Run HTTPS origin.
 */
export function apiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "");
  if (configured && configured.length > 0) return configured;
  return "/backend";
}

export function wsUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (configured && configured.length > 0) return configured;
  return "ws://localhost:3000/v1/realtime";
}

export function firebasePublicConfig() {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  };
}

export function firebaseConfigured(): boolean {
  const c = firebasePublicConfig();
  return Boolean(c.apiKey && c.authDomain && c.projectId && c.appId);
}

/** Prefill for simulation UX only (demo users). */
export function demoPasswordPrefill(): string {
  return process.env.NEXT_PUBLIC_DEMO_PASSWORD?.trim() ?? "";
}

export const DEMO_CLIENT_EMAIL = "cliente@demo.bankai";
export const DEMO_OPERATOR_EMAIL = "operador@demo.bankai";
