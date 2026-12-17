import type {
  ConversationSnapshot,
  DemoActor,
  ClientProfileData,
  TraceStep,
} from "./types";

export const SIMULATED_ACTORS: DemoActor[] = [
  {
    actorId: "demo-customer-1",
    label: "Cliente Demo",
    role: "customer",
    recommended: true,
  },
  {
    actorId: "demo-backoffice-1",
    label: "Operador Backoffice",
    role: "backoffice",
    recommended: false,
  },
];

/**
 * Labeled mock — there is no CRM/profile API.
 * Evidence endpoints + demo fixtures supply real case/txn ids when available.
 */
export const MOCK_CUSTOMER_PROFILE: ClientProfileData = {
  name: "Cliente demo (etiqueta)",
  documentId: "No expuesto por API",
  email: "cliente@demo.bankai",
  phone: "—",
  hasRealBackendData: false,
  products: [
    {
      id: "prod-01",
      name: "Tarjeta (mock UI)",
      type: "Crédito",
      status: "Activa",
    },
  ],
  transactions: [
    {
      id: "demo-transaction-1",
      date: "—",
      merchant: "Ver evidencia API",
      amountBucket: "fixture",
      currency: "—",
      status: "approved",
    },
  ],
};

export const MOCK_CONVERSATIONS: ConversationSnapshot[] = [];

export const MOCK_TRACE_STEPS: Record<string, TraceStep[]> = {};
