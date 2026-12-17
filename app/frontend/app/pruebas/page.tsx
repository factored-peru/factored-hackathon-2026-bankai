"use client";

import { useState } from "react";
import Link from "next/link";
import {
  getLiveHealth,
  getReadiness,
  getCurrentSession,
  getConversations,
} from "../../lib/backend";
import { establishSession } from "../../lib/auth";
import { firebaseConfigured } from "../../lib/config";

type StepResult = { ok: boolean; label: string; detail: string };

export default function PruebasPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [results, setResults] = useState<StepResult[]>([]);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    const out: StepResult[] = [];
    const push = (label: string, ok: boolean, detail: string) => {
      out.push({ ok, label, detail });
      setResults([...out]);
    };

    const live = await getLiveHealth();
    push(
      "Servicio vivo",
      live.ok,
      live.ok
        ? JSON.stringify(live.data ?? { ok: true }).slice(0, 180)
        : live.problem?.title || "fail",
    );

    const ready = await getReadiness();
    push(
      "Servicio listo",
      ready.ok,
      ready.ok
        ? JSON.stringify(ready.data ?? { ok: true }).slice(0, 180)
        : ready.problem?.title || "fail",
    );

    if (!firebaseConfigured()) {
      push("Auth cliente", false, "Configuración incompleta");
      setBusy(false);
      return;
    }

    const session = await establishSession({
      surface: "customer",
      email,
      password,
		locale: "es-PE",
    });
    if (!session.ok) {
      push("Inicio de sesión", false, session.error);
      setBusy(false);
      return;
    }
    push(
      "Inicio de sesión",
      true,
      JSON.stringify({
        userId: session.session.userId,
        roles: session.session.roles,
      }).slice(0, 180),
    );

    const me = await getCurrentSession();
    push(
      "Sesión actual",
      me.ok,
      me.ok
        ? JSON.stringify(me.data ?? { ok: true }).slice(0, 180)
        : me.problem?.title || "fail",
    );

    const convs = await getConversations();
    push(
      "Conversaciones",
      convs.ok,
      convs.ok
        ? JSON.stringify(convs.data ?? { ok: true }).slice(0, 180)
        : convs.problem?.title || "fail",
    );
    setBusy(false);
  };

  return (
    <main style={{ padding: "2rem", maxWidth: 720, margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginBottom: "1rem",
        }}
      >
        <h1 style={{ fontSize: "1.4rem", fontWeight: 800 }}>
          Consola de pruebas
        </h1>
        <Link href="/" className="btn-secondary">
          Inicio
        </Link>
      </div>
      <p
        style={{
          color: "var(--text-muted)",
          marginBottom: "1rem",
          fontSize: "0.9rem",
        }}
      >
        Smoke de conectividad e inicio de sesión de cliente.
      </p>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "0.6rem",
          marginBottom: "1rem",
          maxWidth: 420,
        }}
      >
        <label style={{ fontSize: "0.8rem", fontWeight: 600 }}>
          Email cliente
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

      <button
        type="button"
        className="btn-primary"
        disabled={busy}
        onClick={() => void run()}
      >
        {busy ? "Ejecutando…" : "Probar"}
      </button>
      <ul
        style={{
          marginTop: "1.5rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.6rem",
        }}
      >
        {results.map((r) => (
          <li
            key={r.label}
            className="panel-card"
            style={{
              padding: "0.75rem 1rem",
              borderColor: r.ok
                ? "var(--green-primary)"
                : "var(--red-primary)",
            }}
          >
            <strong>{r.ok ? "OK" : "FAIL"}</strong> {r.label}
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              {r.detail}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
