"use client";

import React, { useState } from "react";
import Link from "next/link";
import { establishSession, type SurfaceRole } from "../lib/auth";
import {
  DEMO_CLIENT_EMAIL,
  DEMO_OPERATOR_EMAIL,
  demoPasswordPrefill,
  firebaseConfigured,
} from "../lib/config";
import type { SafeSession } from "../lib/types";
import { useLocale } from "./LocaleProvider";

type AuthGateProps = {
  surface: SurfaceRole;
  title: string;
  onAuthenticated: (session: SafeSession) => void;
  children: React.ReactNode;
  session: SafeSession | null;
};

export function AuthGate({
  surface,
  title,
  onAuthenticated,
  children,
  session,
}: AuthGateProps) {
  const [email, setEmail] = useState(
    surface === "customer" ? DEMO_CLIENT_EMAIL : DEMO_OPERATOR_EMAIL,
  );
  const [password, setPassword] = useState(demoPasswordPrefill());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firebaseOk = firebaseConfigured();
  const { locale, setLocale } = useLocale();

  const handleEnter = async () => {
    setBusy(true);
    setError(null);
    if (!firebaseOk) {
      setBusy(false);
      setError("No se pudo iniciar sesión. Revisa la configuración.");
      return;
    }
    const result = await establishSession({
	  surface,
      email,
      password,
		locale,
    });
    setBusy(false);
    if (!result.ok) {
      setError("No se pudo iniciar sesión. Verifica email y contraseña.");
      return;
    }
    onAuthenticated(result.session);
  };

  if (session) {
    return <>{children}</>;
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        background: "var(--bg-color)",
      }}
    >
      <header className="app-header">
        <div className="brand-title">
          <Link href="/">Bankai</Link>
          <span className="brand-badge">Dispute Support</span>
        </div>
        <Link href="/" className="btn-secondary">
          Inicio
        </Link>
      </header>

      <main
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
        }}
      >
        <div
          className="panel-card"
          style={{ maxWidth: 440, width: "100%", padding: "1.75rem" }}
        >
          <h1
            style={{
              fontSize: "1.35rem",
              fontWeight: 800,
              marginBottom: "0.5rem",
            }}
          >
            {title}
          </h1>
          <p
            style={{
              color: "var(--text-muted)",
              fontSize: "0.9rem",
              marginBottom: "1.25rem",
            }}
          >
            Acceso de{" "}
            {surface === "customer" ? "cliente" : "operador"} para soporte de disputas.
          </p>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0.6rem",
            }}
          >
			<label style={{ fontSize: "0.8rem", fontWeight: 600 }}>
				Idioma
				<select className="chat-input" style={{ width: "100%", marginTop: 4 }} value={locale} onChange={(e) => setLocale(e.target.value as "es-PE" | "pt-BR")}>
					<option value="es-PE">Español</option><option value="pt-BR">Português (Brasil)</option>
				</select>
			</label>
            <label style={{ fontSize: "0.8rem", fontWeight: 600 }}>
              Email
              <input
                className="chat-input"
                style={{ width: "100%", marginTop: 4 }}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
              />
            </label>
            <label style={{ fontSize: "0.8rem", fontWeight: 600 }}>
              Contraseña
              <input
                type="password"
                className="chat-input"
                style={{ width: "100%", marginTop: 4 }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </label>
          </div>

          {error ? (
            <p
              style={{
                color: "var(--red-primary)",
                fontSize: "0.85rem",
                marginTop: "0.75rem",
              }}
            >
              {error}
            </p>
          ) : null}

          <button
            type="button"
            className="btn-primary"
            style={{
              marginTop: "1.25rem",
              width: "100%",
              justifyContent: "center",
            }}
            disabled={busy || !firebaseOk}
            onClick={() => void handleEnter()}
          >
            {busy ? "Entrando..." : "Probar"}
          </button>
        </div>
      </main>
    </div>
  );
}
