import Link from "next/link";

export default function Home() {
  return (
    <main
      style={{
        flex: 1,
        backgroundColor: "var(--bg-color)",
        padding: "3rem 1.5rem",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div style={{ maxWidth: "720px", width: "100%", textAlign: "center" }}>
        <p
          style={{
            display: "inline-block",
            backgroundColor: "var(--blue-soft)",
            color: "var(--blue-primary)",
            padding: "0.4rem 1rem",
            borderRadius: "20px",
            fontWeight: 700,
            fontSize: "0.85rem",
            marginBottom: "1rem",
          }}
        >
          Dispute Transaction Support
        </p>

        <h1
          style={{
            fontSize: "2.4rem",
            fontWeight: 800,
            color: "var(--text-ink)",
            marginBottom: "0.75rem",
            letterSpacing: "-0.02em",
          }}
        >
          Bankai
        </h1>

        <p
          style={{
            fontSize: "1.05rem",
            color: "var(--text-muted)",
            marginBottom: "2.5rem",
            maxWidth: "560px",
            margin: "0 auto 2.5rem auto",
          }}
        >
          Entrá como cliente o como backoffice para la simulación de soporte de
          disputas.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: "1.25rem",
            textAlign: "left",
          }}
        >
          <Link href="/chat" style={{ textDecoration: "none" }}>
            <div className="panel-card" style={{ padding: "1.6rem 1.4rem", height: "100%" }}>
              <h2
                style={{
                  fontSize: "1.25rem",
                  fontWeight: 700,
                  marginBottom: "0.5rem",
                }}
              >
                Entrar como Cliente
              </h2>
              <p
                style={{
                  fontSize: "0.9rem",
                  color: "var(--text-muted)",
                  lineHeight: 1.5,
                  marginBottom: "1rem",
                }}
              >
                Chat en tiempo real con el asistente, historial de conversación
                y escalamiento cuando hace falta.
              </p>
              <span style={{ color: "var(--blue-primary)", fontWeight: 700 }}>
                Ir al chat →
              </span>
            </div>
          </Link>

          <Link href="/backoffice" style={{ textDecoration: "none" }}>
            <div className="panel-card" style={{ padding: "1.6rem 1.4rem", height: "100%" }}>
              <h2
                style={{
                  fontSize: "1.25rem",
                  fontWeight: 700,
                  marginBottom: "0.5rem",
                }}
              >
                Entrar como Backoffice
              </h2>
              <p
                style={{
                  fontSize: "0.9rem",
                  color: "var(--text-muted)",
                  lineHeight: 1.5,
                  marginBottom: "1rem",
                }}
              >
                Consola de operador: conversaciones del día, alertas y
                aprobación o rechazo de escalamientos.
              </p>
              <span style={{ color: "var(--blue-primary)", fontWeight: 700 }}>
                Abrir backoffice →
              </span>
            </div>
          </Link>
        </div>

        <p style={{ marginTop: "2rem", fontSize: "0.8rem", color: "var(--text-muted)" }}>
          <Link href="/pruebas" style={{ textDecoration: "underline" }}>
            Consola de pruebas
          </Link>
        </p>
      </div>
    </main>
  );
}
