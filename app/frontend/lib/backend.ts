import { apiBase } from "./config";
import type {
  DemoActor,
  DemoFixtures,
  SafeSession,
  ConversationSnapshot,
  TransactionEvidence,
  DisputeEvidence,
  DisputeCase,
  Problem,
  VerifiedAction,
} from "./types";

async function handleResponse<T>(
  res: Response,
): Promise<{ ok: boolean; data?: T; problem?: Problem; status: number }> {
  const status = res.status;
  const contentType = res.headers.get("content-type") || "";

  if (contentType.includes("application/problem+json") || !res.ok) {
    try {
      const problem: Problem = await res.json();
      return { ok: false, problem, status };
    } catch {
      return {
        ok: false,
        status,
        problem: {
          type: "about:blank",
          title: res.statusText || "Error de petición",
          status,
          code: `HTTP-${status}`,
          category: "INTERNAL",
          detail_key: "http_error",
          behavior: {
            retryable: "never",
            financial_effect: "none",
            human_action: "contact_support",
            agent_hint: "ABORT_AND_REPORT",
            retry_after_s: null,
          },
          correlation: { trace_id: "local" },
          occurred_at: new Date().toISOString(),
        },
      };
    }
  }

  try {
    const data = (await res.json()) as T;
    return { ok: true, data, status };
  } catch {
    return { ok: true, status };
  }
}

const jsonHeaders = { "Content-Type": "application/json" };

export async function getLiveHealth() {
  const res = await fetch(`${apiBase()}/v1/health/live`, {
    credentials: "include",
  });
  return handleResponse<{ status: string; service: string }>(res);
}

export async function getReadiness() {
  const res = await fetch(`${apiBase()}/v1/health/ready`, {
    credentials: "include",
  });
  return handleResponse<{ status: string; service: string; details: unknown }>(
    res,
  );
}

export async function getDemoActors() {
  const res = await fetch(`${apiBase()}/v1/demo/actors`, {
    credentials: "include",
  });
  return handleResponse<DemoActor[]>(res);
}

export async function getDemoFixtures() {
  const res = await fetch(`${apiBase()}/v1/demo/fixtures`, {
    credentials: "include",
  });
  return handleResponse<DemoFixtures>(res);
}

/** Demo path: opaque session cookie via Set-Cookie (no Bearer). */
export async function createDemoSession(actorId: string) {
  const res = await fetch(`${apiBase()}/v1/demo/sessions`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ actorId }),
    credentials: "include",
  });
  return handleResponse<{ status: string; role: "customer" | "backoffice" }>(
    res,
  );
}

/**
 * Production/ADR 0006 path: Firebase ID token → opaque session cookie.
 * Subsequent calls use credentials: "include" only (no Bearer).
 */
export async function createFirebaseSession(idToken: string, locale: "es-PE" | "pt-BR") {
  const res = await fetch(`${apiBase()}/v1/sessions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      ...jsonHeaders,
    },
		body: JSON.stringify({ locale }),
    credentials: "include",
  });
  return handleResponse<{ status: string }>(res);
}

export async function updateSessionLocale(locale: "es-PE" | "pt-BR") {
  const res = await fetch(`${apiBase()}/v1/me/preferences`, {
    method: "PATCH", headers: jsonHeaders, body: JSON.stringify({ locale }), credentials: "include",
  });
  return handleResponse<{ locale: "es-PE" | "pt-BR" }>(res);
}

export async function getCurrentSession() {
  const res = await fetch(`${apiBase()}/v1/me`, { credentials: "include" });
  return handleResponse<SafeSession>(res);
}

/** Revokes only the browser's current opaque backend session. */
export async function revokeCurrentSession() {
  const res = await fetch(`${apiBase()}/v1/sessions/current`, {
    method: "DELETE",
    credentials: "include",
  });
  return handleResponse<undefined>(res);
}

export async function getConversations() {
  const res = await fetch(`${apiBase()}/v1/conversations`, {
    credentials: "include",
  });
  return handleResponse<ConversationSnapshot[]>(res);
}

export async function getConversationThread(threadId: string) {
  const res = await fetch(
    `${apiBase()}/v1/conversations/${encodeURIComponent(threadId)}`,
    { credentials: "include" },
  );
  return handleResponse<ConversationSnapshot>(res);
}

export async function getTransactionEvidence(transactionId: string) {
  const res = await fetch(
    `${apiBase()}/v1/transactions/${encodeURIComponent(transactionId)}`,
    { credentials: "include" },
  );
  return handleResponse<TransactionEvidence>(res);
}

export async function getDisputeEvidence(disputeId: string) {
  const res = await fetch(
    `${apiBase()}/v1/disputes/${encodeURIComponent(disputeId)}`,
    { credentials: "include" },
  );
  return handleResponse<DisputeEvidence>(res);
}

export async function getDisputeCase(caseId: string) {
  const res = await fetch(
    `${apiBase()}/v1/dispute-cases/${encodeURIComponent(caseId)}`,
    { credentials: "include" },
  );
  return handleResponse<DisputeCase>(res);
}

export async function requestEscalation(
  caseId: string,
  reasonCode:
    | "unrecognized_transaction"
    | "transaction_declined"
    | "other" = "unrecognized_transaction",
) {
  const res = await fetch(
    `${apiBase()}/v1/dispute-cases/${encodeURIComponent(caseId)}/escalations`,
    {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ reasonCode }),
      credentials: "include",
    },
  );
  return handleResponse<{ case: DisputeCase; approvalId: string }>(res);
}

export async function decideEscalation(
  approvalId: string,
  decision: "approved" | "rejected",
) {
  const res = await fetch(
    `${apiBase()}/v1/approvals/${encodeURIComponent(approvalId)}/decisions`,
    {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ decision }),
      credentials: "include",
    },
  );
  return handleResponse<{
    case?: DisputeCase;
    action: VerifiedAction | null;
    status?: string;
  }>(res);
}

export async function uploadAttachment(file: File, kind: "image" | "audio") {
  const initRes = await fetch(`${apiBase()}/v1/uploads`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({
      kind,
      mediaType: file.type || (kind === "image" ? "image/png" : "audio/mpeg"),
      byteSize: file.size,
      filename: file.name,
    }),
    credentials: "include",
  });
  const initParsed = await handleResponse<{
    attachment: { attachmentId: string };
    uploadUrl: string;
  }>(initRes);
  if (!initParsed.ok || !initParsed.data) {
    return initParsed;
  }

  const { attachment, uploadUrl } = initParsed.data;
  const arrayBuffer = await file.arrayBuffer();
  const putTarget = uploadUrl.startsWith("/v1/")
    ? `${apiBase()}${uploadUrl}`
    : uploadUrl;

  const putRes = await fetch(putTarget, {
    method: "PUT",
    headers: {
      "Content-Type":
        file.type || (kind === "image" ? "image/png" : "audio/mpeg"),
    },
    body: arrayBuffer,
    credentials: "include",
  });
  const putParsed = await handleResponse<unknown>(putRes);
  if (!putParsed.ok) {
    return putParsed;
  }

  const compRes = await fetch(
    `${apiBase()}/v1/uploads/${encodeURIComponent(attachment.attachmentId)}/complete`,
    { method: "POST", credentials: "include" },
  );
  const completed = await handleResponse<{ attachmentId?: string }>(compRes);
  if (completed.ok) {
    return {
      ...completed,
      data: {
        attachmentId: attachment.attachmentId,
        ...(completed.data ?? {}),
      },
    };
  }
  return completed;
}
