"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type AppLocale = "es-PE" | "pt-BR";

const LocaleContext = createContext<{
  locale: AppLocale;
  selected: boolean;
  setLocale: (locale: AppLocale) => void;
}>({ locale: "es-PE", selected: false, setLocale: () => {} });

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>("es-PE");
  const [selected, setSelected] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem("bankai.locale");
    if (saved === "es-PE" || saved === "pt-BR") {
      setLocaleState(saved);
      setSelected(true);
    }
  }, []);
  const setLocale = (next: AppLocale) => {
    setLocaleState(next);
    setSelected(true);
    window.localStorage.setItem("bankai.locale", next);
    document.cookie = `bankai_locale=${next}; Path=/; SameSite=Lax; Max-Age=31536000`;
    document.documentElement.lang = next === "pt-BR" ? "pt-BR" : "es";
  };
  return (
    <LocaleContext.Provider value={{ locale, selected, setLocale }}>
      {children}
      {!selected ? <LanguageDialog onSelect={setLocale} /> : null}
    </LocaleContext.Provider>
  );
}

function LanguageDialog({ onSelect }: { onSelect: (locale: AppLocale) => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="language-title" style={{ position: "fixed", inset: 0, zIndex: 100, display: "grid", placeItems: "center", padding: "1.5rem", background: "rgba(10, 25, 41, .55)" }}>
      <section className="panel-card" style={{ width: "min(100%, 420px)", padding: "1.5rem", textAlign: "center" }}>
        <h1 id="language-title" style={{ fontSize: "1.25rem", fontWeight: 800 }}>Elige tu idioma / Escolha seu idioma</h1>
        <p style={{ color: "var(--text-muted)", margin: "0.75rem 0 1.25rem" }}>Puedes cambiarlo después desde el acceso.</p>
        <div style={{ display: "grid", gap: ".75rem" }}>
          <button type="button" className="btn-primary" onClick={() => onSelect("es-PE")}>Español</button>
          <button type="button" className="btn-secondary" onClick={() => onSelect("pt-BR")}>Português (Brasil)</button>
        </div>
      </section>
    </div>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}
