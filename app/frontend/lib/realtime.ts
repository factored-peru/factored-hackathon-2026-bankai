"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { wsUrl } from "./config";
import type { ServerEvent, ConversationSnapshot } from "./types";

export interface UseRealtimeOptions {
  enabled: boolean;
  onEvent?: (event: ServerEvent) => void;
  onSnapshot?: (snapshot: ConversationSnapshot) => void;
  onDelta?: (delta: {
    threadId: string | null;
    value: string;
    messageId: string;
  }) => void;
  onCompleted?: (completed: {
    threadId: string | null;
    response: string;
    status: string;
    messageId?: string | null;
  }) => void;
  onAlert?: (alert: { approvalId: string; threadId: string | null }) => void;
  onProblem?: (problem: { code: string; threadId: string | null }) => void;
  onStateChange?: (state: { status: string; threadId: string | null }) => void;
  /** Called after socket closes so the UI can rehydrate via HTTP. */
  onDisconnect?: () => void;
}

export function useRealtime(options: UseRealtimeOptions) {
  const [isConnected, setIsConnected] = useState(false);
  const [eventLogs, setEventLogs] = useState<ServerEvent[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const addLog = useCallback((evt: ServerEvent) => {
    let isWarning = false;
    if (evt.type === "problem") {
      isWarning = true;
    } else if (
      evt.type === "session.ready" &&
      (!evt.payload?.userId || !Array.isArray(evt.payload?.roles))
    ) {
      isWarning = true;
    } else if (
      evt.type === "conversation.snapshot" &&
      (!evt.payload?.threadId || !evt.payload?.trace)
    ) {
      isWarning = true;
    }

    const logItem: ServerEvent = {
      ...evt,
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      isWarning,
    };

    setEventLogs((prev) => [logItem, ...prev].slice(0, 200));
  }, []);

  const disconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setIsConnected(false);
  }, []);

  const connect = useCallback(() => {
    if (!optionsRef.current.enabled) return;
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    try {
      const ws = new WebSocket(wsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed: ServerEvent = JSON.parse(event.data);
          addLog(parsed);
          const opts = optionsRef.current;
          opts.onEvent?.(parsed);

          switch (parsed.type) {
            case "conversation.snapshot":
              if (opts.onSnapshot && parsed.payload) {
                opts.onSnapshot(parsed.payload as unknown as ConversationSnapshot);
              }
              break;
            case "run.state":
              if (opts.onStateChange && parsed.payload?.status) {
                opts.onStateChange({
                  status: parsed.payload.status,
                  threadId: parsed.threadId,
                });
              }
              break;
            case "assistant.delta":
              if (opts.onDelta && parsed.payload?.value && parsed.payload.messageId) {
                opts.onDelta({
                  threadId: parsed.threadId,
                  value: String(parsed.payload.value),
                  messageId: String(parsed.payload.messageId),
                });
              }
              break;
            case "assistant.completed":
              if (opts.onCompleted && parsed.payload?.response) {
                opts.onCompleted({
                  threadId: parsed.threadId,
                  response: String(parsed.payload.response),
                  status: String(parsed.payload.status ?? "completed"),
                  messageId: parsed.payload.messageId
                    ? String(parsed.payload.messageId)
                    : null,
                });
              }
              break;
            case "hitl.created":
            case "backoffice.alert":
              if (opts.onAlert && parsed.payload?.approvalId) {
                opts.onAlert({
                  approvalId: String(parsed.payload.approvalId),
                  threadId: parsed.threadId,
                });
              }
              break;
            case "problem":
              if (opts.onProblem && parsed.payload?.code) {
                opts.onProblem({
                  code: String(parsed.payload.code),
                  threadId: parsed.threadId,
                });
              }
              break;
          }
        } catch (e) {
          console.error("Error parsing WS message:", e);
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        optionsRef.current.onDisconnect?.();
      };

      ws.onerror = () => {
        setIsConnected(false);
      };
    } catch {
      console.warn("WS connection attempt pending session cookie");
    }
  }, [addLog]);

  const sendChat = useCallback(
    (data: {
      clientMessageId: string;
      text?: string;
      threadId?: string;
      attachmentIds?: string[];
    }) => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        console.warn("Cannot send WS message: Socket not open");
        return false;
      }

      const payload = {
        type: "chat.send",
        clientMessageId: data.clientMessageId,
        ...(data.threadId ? { threadId: data.threadId } : {}),
        ...(data.text ? { text: data.text } : {}),
        attachmentIds: data.attachmentIds || [],
      };

      wsRef.current.send(JSON.stringify(payload));
      addLog({
        type: "chat.send",
        threadId: data.threadId || null,
        traceId: null,
        revision: null,
        payload,
      });
      return true;
    },
    [addLog],
  );

  const subscribeThread = useCallback(
    (threadId: string) => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
      const payload = {
        type: "conversation.subscribe",
        threadId,
      };
      wsRef.current.send(JSON.stringify(payload));
      addLog({
        type: "conversation.subscribe",
        threadId,
        traceId: null,
        revision: null,
        payload,
      });
    },
    [addLog],
  );

  const clearLogs = useCallback(() => {
    setEventLogs([]);
  }, []);

  useEffect(() => {
    if (!options.enabled) {
      disconnect();
    }
    return () => {
      disconnect();
    };
  }, [options.enabled, disconnect]);

  return {
    isConnected,
    eventLogs,
    connect,
    disconnect,
    sendChat,
    subscribeThread,
    clearLogs,
  };
}
