import { describe, expect, test } from "bun:test";
import {
  isPrivacyPlaceholder,
  mergeMessages,
  shouldApplySnapshot,
  upsertMessage,
} from "../lib/chat-transcript";
import type { ConversationMessage } from "../lib/types";

const msg = (
  partial: Partial<ConversationMessage> &
    Pick<ConversationMessage, "messageId" | "role" | "content">,
): ConversationMessage => ({
  attachments: [],
  createdAt: "2026-10-06T00:00:00.000Z",
  ...partial,
});

describe("chat-transcript merge", () => {
  test("preserves optimistic customer text over privacy placeholder", () => {
    const prev = [
      msg({
        messageId: "client-1",
        role: "customer",
        content: "Quiero hablar con un humano",
      }),
    ];
    const incoming = [
      msg({
        messageId: "client-1",
        role: "customer",
        content: "[Mensaje de cliente recibido; contenido privado]",
      }),
      msg({
        messageId: "trace:assistant",
        role: "assistant",
        content: "pendiente",
      }),
    ];
    const merged = mergeMessages(prev, incoming);
    expect(merged[0]?.content).toBe("Quiero hablar con un humano");
    expect(isPrivacyPlaceholder(incoming[0]!.content)).toBe(true);
  });

  test("ignores stale revisions", () => {
    expect(shouldApplySnapshot(null, 0)).toBe(true);
    expect(shouldApplySnapshot(2, 3)).toBe(true);
    expect(shouldApplySnapshot(3, 3)).toBe(false);
    expect(shouldApplySnapshot(3, 2)).toBe(false);
  });

  test("upsertMessage updates assistant by id without inventing duplicates", () => {
    const prev = [
      msg({ messageId: "a1", role: "assistant", content: "Hola" }),
    ];
    const next = upsertMessage(prev, {
      messageId: "a1",
      role: "assistant",
      content: "Hola mundo",
      attachments: [],
      createdAt: "2026-10-06T00:00:01.000Z",
    });
    expect(next).toHaveLength(1);
    expect(next[0]?.content).toBe("Hola mundo");
  });
});
