"use client";

import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import { firebaseConfigured, firebasePublicConfig } from "./config";
import { createFirebaseSession, getCurrentSession } from "./backend";
import type { SafeSession } from "./types";

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

function getFirebaseAuth(): Auth | null {
  if (!firebaseConfigured()) return null;
  if (!app) {
    app = getApps()[0] ?? initializeApp(firebasePublicConfig());
  }
  if (!auth) {
    auth = getAuth(app);
  }
  return auth;
}

export type SurfaceRole = "customer" | "backoffice";

export async function establishSession(input: {
	surface: SurfaceRole;
	email?: string;
	password?: string;
	locale: "es-PE" | "pt-BR";
}): Promise<{ ok: true; session: SafeSession } | { ok: false; error: string }> {
	{
    const firebaseAuth = getFirebaseAuth();
    if (!firebaseAuth) {
      return {
        ok: false,
        error: "No se pudo iniciar sesión. Revisa la configuración.",
      };
    }
    if (!input.email || !input.password) {
      return { ok: false, error: "Email y contraseña requeridos" };
    }
    let user: User;
    try {
      const cred = await signInWithEmailAndPassword(
        firebaseAuth,
        input.email,
        input.password,
      );
      user = cred.user;
    } catch {
      return {
        ok: false,
        error: "No se pudo iniciar sesión. Verifica email y contraseña.",
      };
    }
    const idToken = await user.getIdToken();
		const sessionRes = await createFirebaseSession(idToken, input.locale);
    if (!sessionRes.ok) {
      return {
        ok: false,
        error: "No se pudo iniciar sesión. Intenta de nuevo.",
      };
    }
  }

  const me = await getCurrentSession();
  if (!me.ok || !me.data) {
    return {
      ok: false,
      error: "No se pudo confirmar la sesión. Intenta de nuevo.",
    };
  }
  return { ok: true, session: me.data };
}

export async function clearFirebaseAuth(): Promise<void> {
  const firebaseAuth = getFirebaseAuth();
  if (firebaseAuth) {
    await signOut(firebaseAuth);
  }
}
