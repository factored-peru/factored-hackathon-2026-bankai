import type { ConversationMessage } from "./types";

/** Backend persists customer text as privacy placeholders (ADR 0016). */
const PRIVACY_PLACEHOLDER_MARKERS = [
  "[Mensaje de cliente recibido",
  "[Mensaje de cliente y ",
  "adjunto(s) recibido",
] as const;

export type ChatRunStatus =
  | "idle"
  | "busy"
  | "pending_approval"
  | "failed"
  | "denied"
  | "completed";

export function isPrivacyPlaceholder(content: string | undefined | null): boolean {
  if (!content) return false;
  return PRIVACY_PLACEHOLDER_MARKERS.some((marker) => content.includes(marker));
}

export function shouldApplySnapshot(
  lastRevision: number | null,
  revision: number | undefined | null,
): boolean {
  if (revision === undefined || revision === null || Number.isNaN(revision)) {
    return true;
  }
  if (lastRevision === null) return true;
  return revision > lastRevision;
}

export function runStatusFromTrace(
  status: string | undefined | null,
): ChatRunStatus {
  switch (status) {
    case "queued":
    case "normalizing":
    case "deciding":
    case "generating":
    case "retrieving":
      return "busy";
    case "pending_approval":
      return "pending_approval";
    case "failed":
      return "failed";
    case "denied":
      return "denied";
    case "completed":
      return "completed";
    case "awaiting_clarification":
      return "idle";
    default:
      return "idle";
  }
}

export function composerLocked(status: ChatRunStatus): boolean {
  return status === "busy" || status === "pending_approval";
}

export function composerPlaceholder(status: ChatRunStatus): string {
  if (status === "pending_approval") {
    return "Esperando aprobación de un asesor…";
  }
  if (status === "busy") {
    return "Procesando…";
  }
  return "Escribe tu mensaje aquí... (Enter para enviar, Shift+Enter para nueva línea)";
}

function preferCustomerDisplay(
  prev: ConversationMessage | undefined,
  incoming: ConversationMessage,
): ConversationMessage {
  if (incoming.role !== "customer") return incoming;
  if (!prev || prev.messageId !== incoming.messageId) return incoming;
  if (
    isPrivacyPlaceholder(incoming.content) &&
    prev.content &&
    !isPrivacyPlaceholder(prev.content)
  ) {
    return { ...incoming, content: prev.content };
  }
  return incoming;
}

function preferAssistantDisplay(
  prev: ConversationMessage | undefined,
  incoming: ConversationMessage,
): ConversationMessage {
  if (incoming.role !== "assistant") return incoming;
  if (!prev || prev.messageId !== incoming.messageId) return incoming;
  const prevLen = prev.content?.length ?? 0;
  const nextLen = incoming.content?.length ?? 0;
  // Avoid wiping a longer in-flight stream with an empty/short intermediate snapshot.
  if (nextLen === 0 && prevLen > 0) {
    return { ...incoming, content: prev.content };
  }
  if (nextLen > 0 && nextLen < prevLen && !incoming.content.trim()) {
    return { ...incoming, content: prev.content };
  }
  return incoming;
}

/**
 * Merge server snapshot messages into local transcript by messageId.
 * Preserves optimistic customer text when the server only has a privacy placeholder.
 * Keeps local-only messages (not yet on server) appended at the end.
 */
export function mergeMessages(
  prev: ConversationMessage[],
  incoming: ConversationMessage[],
): ConversationMessage[] {
  const prevById = new Map(prev.map((m) => [m.messageId, m]));
  const merged: ConversationMessage[] = incoming.map((sMsg) => {
    const local = prevById.get(sMsg.messageId);
    if (sMsg.role === "customer") return preferCustomerDisplay(local, sMsg);
    if (sMsg.role === "assistant") return preferAssistantDisplay(local, sMsg);
    return sMsg;
  });
  const incomingIds = new Set(incoming.map((m) => m.messageId));
  for (const local of prev) {
    if (!incomingIds.has(local.messageId)) {
      merged.push(local);
    }
  }
  return merged;
}

/** Upsert a single message (streaming / completed) without replacing the list. */
export function upsertMessage(
  prev: ConversationMessage[],
  message: ConversationMessage,
): ConversationMessage[] {
  const idx = prev.findIndex((m) => m.messageId === message.messageId);
  if (idx < 0) return [...prev, message];
  const next = [...prev];
  const existing = next[idx]!;
  if (
    message.role === "assistant" &&
    (message.content?.length ?? 0) < (existing.content?.length ?? 0) &&
    message.content !== existing.content
  ) {
    // Prefer longer stream unless explicit replace with non-empty equal-or-longer.
    if ((message.content?.length ?? 0) === 0) {
      return prev;
    }
  }
  next[idx] = { ...existing, ...message };
  return next;
}
