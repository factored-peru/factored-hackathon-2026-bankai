# ADR 0006: Autenticación Firebase y autorización backend

## Status

Accepted

## Context

Cliente y operador requieren una identidad demostrable para Dispute Transaction
Support sin integrar banca real durante el MVP.

## Decision

Firebase Auth verifica la identidad; Firestore `user_profiles` es la fuente
durable de tenant, rol y capabilities. El frontend entrega un ID token al
backend; Firebase Admin lo verifica server-side. Fuera de desarrollo,
`AUTH_DEFAULT_TENANT_ID` fija el tenant y una cuenta sin perfil activo falla
cerrada. Los claims no autorizan ni seleccionan tenant en la ruta productiva.
SessionManager emite una sesión opaca con protección CSRF y conserva el idioma
elegido (`es-PE` o `pt-BR`).

El backend falla cerrado ante token inválido, expirado, emisor/audience
incorrecto o rol insuficiente. Ninguna tool, consulta BigQuery o operación de
grafo confía en atributos enviados por el navegador o el prompt.

## Consequences

La identidad bancaria real, biometría, DNI y RENIEC quedan fuera del MVP. El
frontend nunca recibe credenciales privilegiadas de Google Cloud.
