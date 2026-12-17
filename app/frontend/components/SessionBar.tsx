"use client";

import React from "react";
import Link from "next/link";
import type { SafeSession } from "../lib/types";
import { useLocale, type AppLocale } from "./LocaleProvider";

type SessionBarProps = {
  session: SafeSession;
  isConnected: boolean;
  onReconnect: () => void;
  onLogout: () => void;
  /** Starts a local empty thread; the backend creates it on the next send. */
  onNewConversation?: () => void;
  isConnecting?: boolean;
	surfaceLabel: string;
	onLocaleChange?: (locale: AppLocale) => void;
};

export function SessionBar({
  session,
  isConnected,
  onReconnect,
  onLogout,
  onNewConversation,
  isConnecting = false,
	surfaceLabel,
	onLocaleChange,
}: SessionBarProps) {
	const { locale, setLocale } = useLocale();
  return (
    <header className="app-header">
      <div className="brand-title">
        <Link href="/">Bankai</Link>
        <span className="brand-badge">{surfaceLabel}</span>
      </div>
      <div className="header-controls">
        <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
          {session.userId} · {session.roles.join(", ")}
        </span>
		<select
			aria-label="Idioma"
			className="btn-secondary"
			value={locale}
			onChange={(event) => {
				const next = event.target.value as AppLocale;
				setLocale(next);
				onLocaleChange?.(next);
			}}
		>
			<option value="es-PE">ES</option><option value="pt-BR">PT</option>
		</select>
        <button
          type="button"
          className="btn-primary"
          onClick={onReconnect}
          disabled={isConnecting}
        >
          {isConnecting
            ? "..."
            : isConnected
              ? "Reconectar"
              : "Conectar"}
        </button>
        <div
          className={`status-badge ${isConnected ? "connected" : "disconnected"}`}
        >
          <span
            className={`status-dot ${isConnected ? "connected" : "disconnected"}`}
          />
          <span>{isConnected ? "En línea" : "Sin conexión"}</span>
        </div>
        {onNewConversation && (
          <button
            type="button"
            className="btn-secondary"
            onClick={onNewConversation}
          >
            Nueva conversación
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={onLogout}>
          Cerrar sesión
        </button>
      </div>
    </header>
  );
}
