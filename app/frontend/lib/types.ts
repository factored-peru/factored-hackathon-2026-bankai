export type DemoActorRole = "customer" | "backoffice";

export type DemoActor = {
  actorId: string;
  label: string;
  role: DemoActorRole;
  recommended: boolean;
};

export type DemoFixtures = {
  transactionId: string;
  disputeId: string;
  caseId: string;
};

export type SafeSession = {
  userId: string;
  tenantId: string;
  roles: string[];
  capabilities: string[];
	locale: "es-PE" | "pt-BR";
};

export type Problem = {
  type: string;
  title: string;
  status: number;
  code: string;
  category: string;
  detail_key: string;
  behavior: {
    retryable: string;
    financial_effect: string;
    human_action: string;
    agent_hint: string;
    retry_after_s: number | null;
  };
  correlation: { trace_id: string };
  occurred_at: string;
};

export type SafeAttachment = {
  attachmentId: string;
  kind: "image" | "audio";
  mediaType: string;
  status: string;
};

export type ConversationMessage = {
  messageId: string;
  role: "customer" | "assistant" | "backoffice" | "system";
  content: string;
  attachments: SafeAttachment[];
  createdAt: string;
};

export type ConversationTrace = {
  traceId: string;
  status: string;
  reasonCode: string | null;
  decisionId: string | null;
  workflowId: string | null;
  approvalId: string | null;
  updatedAt: string;
};

export type ConversationSnapshot = {
  threadId: string;
  tenantId: string;
  ownerUserId: string;
  revision: number;
  messages: ConversationMessage[];
  trace: ConversationTrace;
};

export type TransactionEvidence = {
  transactionId: string;
  status: string;
  merchantLabel?: string | null;
  amountBucket?: string | null;
  currency?: string | null;
  occurredAt?: string | null;
};

export type DisputeEvidence = {
  disputeId: string;
  status: string;
  reasonCode?: string | null;
};

export type DisputeCase = {
  caseId: string;
  status: string;
  approvalId?: string | null;
};

export type VerifiedAction = {
  effect: string;
};

export type TraceStep = {
  id: string;
  title: string;
  timestamp: string;
  isInvasive: boolean;
  actorType: "bot" | "human_pending" | "human_approved" | "human_rejected";
  approvalId?: string;
  status?: "pending" | "approved" | "rejected";
};

export type ClientProfileData = {
  name: string;
  documentId: string;
  email: string;
  phone: string;
  hasRealBackendData: boolean;
  products: Array<{ id: string; name: string; type: string; status: string }>;
  transactions: Array<{
    id: string;
    date: string;
    merchant: string;
    amountBucket: string;
    currency: string;
    status: string;
  }>;
};

export type ServerEvent = {
  type: string;
  threadId: string | null;
  traceId: string | null;
  revision: number | null;
  payload?: Record<string, unknown> & {
    userId?: string;
    roles?: string[];
    threadId?: string;
    trace?: ConversationTrace;
    status?: string;
    value?: string;
    messageId?: string;
    response?: string;
    approvalId?: string;
    code?: string;
  };
  timestamp?: string;
  isWarning?: boolean;
};
