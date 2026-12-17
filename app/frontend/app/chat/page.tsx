"use client";

import React, { useState, useCallback, useRef, useEffect } from "react";
import { AuthGate } from "../../components/AuthGate";
import { SessionBar } from "../../components/SessionBar";
import { Chat } from "../../components/Chat";
import type { ConversationMessage, SafeSession } from "../../lib/types";
import { getConversationThread, revokeCurrentSession, updateSessionLocale } from "../../lib/backend";
import { clearFirebaseAuth } from "../../lib/auth";
import { useRealtime } from "../../lib/realtime";
import {
  composerLocked,
  composerPlaceholder,
  mergeMessages,
  runStatusFromTrace,
  shouldApplySnapshot,
  upsertMessage,
  type ChatRunStatus,
} from "../../lib/chat-transcript";

export default function ChatPage() {
  const [session, setSession] = useState<SafeSession | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [currentThreadId, setCurrentThreadId] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<ChatRunStatus>("idle");
  const [systemAlert, setSystemAlert] = useState<string | null>(null);
  const [problemAlert, setProblemAlert] = useState<string | null>(null);

  const logout = useCallback(async () => {
    await revokeCurrentSession();
    await clearFirebaseAuth();
    setSession(null);
    window.location.assign("/");
  }, []);

  const streamingMsgIdRef = useRef<string | null>(null);
  const streamingTextRef = useRef<string>("");
  const threadIdRef = useRef<string | null>(null);
  const retiredThreadIdsRef = useRef<Set<string>>(new Set());
  const lastRevisionRef = useRef<number | null>(null);
  const runStatusRef = useRef<ChatRunStatus>("idle");

  useEffect(() => {
    threadIdRef.current = currentThreadId;
  }, [currentThreadId]);

  useEffect(() => {
    runStatusRef.current = runStatus;
  }, [runStatus]);

  const applyRunStatus = useCallback((status: ChatRunStatus) => {
    runStatusRef.current = status;
    setRunStatus(status);
  }, []);

  const rehydrate = useCallback(async () => {
    const tid = threadIdRef.current;
    if (!tid) return;
    const res = await getConversationThread(tid);
    if (!res.ok || !res.data) return;
    const snap = res.data;
    if (!shouldApplySnapshot(lastRevisionRef.current, snap.revision)) return;
    lastRevisionRef.current = snap.revision;
    setCurrentThreadId(snap.threadId);
    applyRunStatus(runStatusFromTrace(snap.trace?.status));
    setMessages((prev) => mergeMessages(prev, snap.messages ?? []));
  }, [applyRunStatus]);

  const onSnapshot = useCallback(
    (snapshot: {
      threadId?: string;
      revision?: number;
      messages?: ConversationMessage[];
      trace?: { status?: string; reasonCode?: string | null };
    }) => {
      if (
        snapshot.threadId &&
        retiredThreadIdsRef.current.has(snapshot.threadId)
      ) {
        return;
      }
      if (
        !shouldApplySnapshot(lastRevisionRef.current, snapshot.revision ?? null)
      ) {
        return;
      }
      if (typeof snapshot.revision === "number") {
        lastRevisionRef.current = snapshot.revision;
      }
      if (snapshot.threadId) {
        threadIdRef.current = snapshot.threadId;
        setCurrentThreadId(snapshot.threadId);
      }
      if (snapshot.trace?.status) {
        const next = runStatusFromTrace(snapshot.trace.status);
        applyRunStatus(next);
        if (next === "failed") {
          // Escape sticky failed threads on the next customer send.
          setProblemAlert(
            snapshot.trace.reasonCode
              ? `No se pudo completar: ${snapshot.trace.reasonCode}`
              : "No se pudo completar la respuesta. Puedes intentar de nuevo.",
          );
        }
      }
      if (Array.isArray(snapshot.messages)) {
        setMessages((prev) => mergeMessages(prev, snapshot.messages!));
      }
    },
    [applyRunStatus],
  );

  const realtime = useRealtime({
    enabled: Boolean(session),
    onSnapshot,
    onStateChange: ({ status, threadId }) => {
      if (threadId && retiredThreadIdsRef.current.has(threadId)) {
        return;
      }
      if (threadId && threadIdRef.current && threadId !== threadIdRef.current) {
        return;
      }
      const next = runStatusFromTrace(status);
      applyRunStatus(next);
      if (next === "pending_approval") {
        streamingMsgIdRef.current = null;
        streamingTextRef.current = "";
      }
    },
    onDelta: ({ messageId, value, threadId }) => {
      if (threadId && retiredThreadIdsRef.current.has(threadId)) {
        return;
      }
      if (threadId && threadIdRef.current && threadId !== threadIdRef.current) {
        return;
      }
      applyRunStatus("busy");
      if (streamingMsgIdRef.current !== messageId) {
        streamingMsgIdRef.current = messageId;
        streamingTextRef.current = value;
        setMessages((prev) =>
          upsertMessage(prev, {
            messageId,
            role: "assistant",
            content: value,
            attachments: [],
            createdAt: new Date().toISOString(),
          }),
        );
      } else {
        streamingTextRef.current += value;
        const updated = streamingTextRef.current;
        setMessages((prev) =>
          upsertMessage(prev, {
            messageId,
            role: "assistant",
            content: updated,
            attachments: [],
            createdAt: new Date().toISOString(),
          }),
        );
      }
    },
    onCompleted: ({ response, status, threadId, messageId }) => {
      if (threadId && retiredThreadIdsRef.current.has(threadId)) {
        return;
      }
      if (threadId && threadIdRef.current && threadId !== threadIdRef.current) {
        return;
      }
      const next = runStatusFromTrace(status);
      applyRunStatus(next === "busy" ? "completed" : next);
      const targetId = messageId || streamingMsgIdRef.current;
      if (targetId) {
        setMessages((prev) =>
          upsertMessage(prev, {
            messageId: targetId,
            role: "assistant",
            content: response,
            attachments: [],
            createdAt: new Date().toISOString(),
          }),
        );
      } else {
        setMessages((prev) => {
          if (prev.some((m) => m.role === "assistant" && m.content === response)) {
            return prev;
          }
          const lastAssistant = [...prev]
            .reverse()
            .find((m) => m.role === "assistant");
          if (lastAssistant) {
            return upsertMessage(prev, {
              ...lastAssistant,
              content: response,
            });
          }
          return prev;
        });
      }
      streamingMsgIdRef.current = null;
      streamingTextRef.current = "";
    },
    onAlert: ({ approvalId, threadId }) => {
      if (threadId && retiredThreadIdsRef.current.has(threadId)) {
        return;
      }
      if (threadId && threadIdRef.current && threadId !== threadIdRef.current) {
        return;
      }
      applyRunStatus("pending_approval");
      streamingMsgIdRef.current = null;
      streamingTextRef.current = "";
      setSystemAlert(
        `Aprobación humana requerida (${approvalId.slice(0, 8)}…). Un operador de backoffice revisará el caso.`,
      );
    },
    onProblem: ({ code }) => {
      applyRunStatus("failed");
      setProblemAlert(`Problema del backend: ${code}`);
    },
    onDisconnect: () => {
      void rehydrate();
    },
  });

  const connectWs = useCallback(() => {
    realtime.connect();
  }, [realtime]);

  useEffect(() => {
    if (session) {
      connectWs();
    }
  }, [session, connectWs]);

  const handleSendMessage = (text: string, attachmentIds: string[] = []) => {
    if (composerLocked(runStatusRef.current)) return;
    setProblemAlert(null);
    const userMessage: ConversationMessage = {
      messageId: `client-${Date.now()}`,
      role: "customer",
      content:
        text ||
        (attachmentIds.length > 0
          ? `[${attachmentIds.length} adjunto(s)]`
          : ""),
      attachments: attachmentIds.map((id) => ({
        attachmentId: id,
        kind: "image",
        mediaType: "image/png",
        status: "ready",
      })),
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMessage]);
    applyRunStatus("busy");
    const sent = realtime.sendChat({
      clientMessageId: userMessage.messageId,
      text,
      threadId: currentThreadId || undefined,
      attachmentIds,
    });
    if (!sent) {
      applyRunStatus("failed");
      setProblemAlert("No hay conexión en tiempo real. Reconecta e intenta de nuevo.");
    }
  };

  const startNewConversation = useCallback(() => {
    const current = threadIdRef.current;
    if (current) retiredThreadIdsRef.current.add(current);
    threadIdRef.current = null;
    lastRevisionRef.current = null;
    streamingMsgIdRef.current = null;
    streamingTextRef.current = "";
    setCurrentThreadId(null);
    setMessages([]);
    setSystemAlert(null);
    setProblemAlert(null);
    applyRunStatus("idle");
  }, [applyRunStatus]);

  const locked = composerLocked(runStatus);
  const isTyping = runStatus === "busy";

  return (
    <AuthGate
      surface="customer"
      title="Entrar como Cliente"
      session={session}
      onAuthenticated={(s) => setSession(s)}
    >
      {session ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            height: "100vh",
            backgroundColor: "var(--bg-color)",
          }}
        >
          <SessionBar
            session={session}
            isConnected={realtime.isConnected}
            onReconnect={connectWs}
            onLogout={() => void logout()}
			onLocaleChange={(locale) => void updateSessionLocale(locale).then((result) => {
				if (result.ok) setSession((current) => current ? { ...current, locale } : current);
			})}
            onNewConversation={startNewConversation}
            surfaceLabel="Cliente"
          />
          <div style={{ flex: 1, overflow: "hidden" }}>
            <Chat
              messages={messages}
              onSendMessage={handleSendMessage}
              isTyping={isTyping}
              systemAlert={systemAlert}
              problemAlert={problemAlert}
              isRealMode={true}
              disabled={locked}
              placeholder={composerPlaceholder(runStatus)}
            />
          </div>
        </div>
      ) : null}
    </AuthGate>
  );
}
