"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { AuthGate } from "../../components/AuthGate";
import { SessionBar } from "../../components/SessionBar";
import { ConversationList } from "../../components/ConversationList";
import { Chat } from "../../components/Chat";
import { Traceability } from "../../components/Traceability";
import type {
  ConversationSnapshot,
  TraceStep,
  ConversationMessage,
  SafeSession,
} from "../../lib/types";
import {
  getConversations,
  getConversationThread,
	 revokeCurrentSession,
	 updateSessionLocale,
} from "../../lib/backend";
import { clearFirebaseAuth } from "../../lib/auth";
import { useRealtime } from "../../lib/realtime";
import {
  composerLocked,
  composerPlaceholder,
  mergeMessages,
  runStatusFromTrace,
  shouldApplySnapshot,
  type ChatRunStatus,
} from "../../lib/chat-transcript";

function buildTraceStepsForSnapshot(snapshot: ConversationSnapshot): TraceStep[] {
  const steps: TraceStep[] = [
    {
      id: `step-norm-${snapshot.threadId}`,
      title: "Identificación y normalización",
      timestamp: new Date(snapshot.trace?.updatedAt || Date.now()).toLocaleTimeString(
        [],
        { hour: "2-digit", minute: "2-digit" },
      ),
      isInvasive: false,
      actorType: "bot",
      status: "approved",
    },
  ];

  const hasApproval = Boolean(
    snapshot.trace?.approvalId || snapshot.trace?.status === "pending_approval",
  );

  if (hasApproval) {
    const isPending = snapshot.trace?.status === "pending_approval";
    const isDenied = snapshot.trace?.status === "denied";
    steps.unshift({
      id: `step-appr-${snapshot.threadId}-${snapshot.trace?.approvalId || "x"}`,
      title: "Escalamiento — aprobación requerida",
      timestamp: new Date(snapshot.trace?.updatedAt || Date.now()).toLocaleTimeString(
        [],
        { hour: "2-digit", minute: "2-digit" },
      ),
      isInvasive: true,
      actorType: isPending
        ? "human_pending"
        : isDenied
          ? "human_rejected"
          : "human_approved",
      approvalId: snapshot.trace?.approvalId || undefined,
      status: isPending ? "pending" : isDenied ? "rejected" : "approved",
    });
  }

  return steps;
}

export default function BackofficePage() {
  const [session, setSession] = useState<SafeSession | null>(null);
  const [conversations, setConversations] = useState<ConversationSnapshot[]>(
    [],
  );
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [traceStepsMap, setTraceStepsMap] = useState<
    Record<string, TraceStep[]>
  >({});
  const [runStatus, setRunStatus] = useState<ChatRunStatus>("idle");
  const [systemAlert, setSystemAlert] = useState<string | null>(null);
  const [problemAlert, setProblemAlert] = useState<string | null>(null);
  const selectedThreadRef = useRef<string | null>(null);
  const revisionByThreadRef = useRef<Record<string, number>>({});

  const logout = useCallback(async () => {
    await revokeCurrentSession();
    await clearFirebaseAuth();
    setSession(null);
    window.location.assign("/");
  }, []);

  useEffect(() => {
    selectedThreadRef.current = selectedThreadId;
  }, [selectedThreadId]);

  const selectedConversation =
    conversations.find((c) => c.threadId === selectedThreadId) ||
    conversations[0] ||
    null;

  const fetchRealData = useCallback(async () => {
    const convsRes = await getConversations();
    if (convsRes.ok && convsRes.data) {
      setConversations((prev) => {
        const byId = new Map(prev.map((c) => [c.threadId, c]));
        return convsRes.data!.map((incoming) => {
          const local = byId.get(incoming.threadId);
          if (
            local &&
            !shouldApplySnapshot(local.revision, incoming.revision)
          ) {
            return local;
          }
          revisionByThreadRef.current[incoming.threadId] = incoming.revision;
          if (!local) return incoming;
          return {
            ...incoming,
            messages: mergeMessages(local.messages, incoming.messages),
          };
        });
      });
      const newTraceMap: Record<string, TraceStep[]> = {};
      for (const snap of convsRes.data) {
        newTraceMap[snap.threadId] = buildTraceStepsForSnapshot(snap);
      }
      setTraceStepsMap((prev) => ({ ...prev, ...newTraceMap }));
      if (convsRes.data.length > 0) {
        setSelectedThreadId((prev) => {
          if (!prev || !convsRes.data?.some((c) => c.threadId === prev)) {
            return convsRes.data![0].threadId;
          }
          return prev;
        });
      }
    }

	}, []);

  const onSnapshot = useCallback((snapshot: ConversationSnapshot) => {
    const last = revisionByThreadRef.current[snapshot.threadId] ?? null;
    if (!shouldApplySnapshot(last, snapshot.revision)) return;
    revisionByThreadRef.current[snapshot.threadId] = snapshot.revision;
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.threadId === snapshot.threadId);
      if (idx >= 0) {
        const next = [...prev];
        const local = next[idx]!;
        next[idx] = {
          ...snapshot,
          messages: mergeMessages(local.messages, snapshot.messages),
        };
        return next;
      }
      return [snapshot, ...prev];
    });
    setTraceStepsMap((prevMap) => ({
      ...prevMap,
      [snapshot.threadId]: buildTraceStepsForSnapshot(snapshot),
    }));
    if (
      snapshot.threadId === selectedThreadRef.current ||
      !selectedThreadRef.current
    ) {
      setRunStatus(runStatusFromTrace(snapshot.trace?.status));
    }
  }, []);

  const realtime = useRealtime({
    enabled: Boolean(session),
    onSnapshot,
    onAlert: ({ approvalId, threadId }) => {
      const target = threadId || selectedThreadRef.current;
      setSystemAlert(`Aprobación pendiente: ${approvalId.slice(0, 10)}…`);
      if (target && target === selectedThreadRef.current) {
        setRunStatus("pending_approval");
      }
      if (!target) {
        void fetchRealData();
        return;
      }
      setTraceStepsMap((prevMap) => {
        const currentSteps = prevMap[target] || [];
        if (currentSteps.some((s) => s.approvalId === approvalId)) {
          return prevMap;
        }
        const newStep: TraceStep = {
          id: `step-alert-${Date.now()}`,
          title: "Escalamiento — aprobación requerida",
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          isInvasive: true,
          actorType: "human_pending",
          approvalId,
          status: "pending",
        };
        return { ...prevMap, [target]: [newStep, ...currentSteps] };
      });
      void fetchRealData();
    },
    onStateChange: ({ status, threadId }) => {
      if (threadId && threadId !== selectedThreadRef.current) return;
      setRunStatus(runStatusFromTrace(status));
    },
    onCompleted: ({ status, threadId }) => {
      if (threadId && threadId !== selectedThreadRef.current) return;
      const next = runStatusFromTrace(status);
      setRunStatus(next === "busy" ? "completed" : next);
      void fetchRealData();
    },
    onProblem: ({ code }) => setProblemAlert(`Error: ${code}`),
    onDisconnect: () => {
      void fetchRealData();
    },
  });

  const connectWs = useCallback(() => {
    realtime.connect();
  }, [realtime]);

  useEffect(() => {
    if (!session) return;
    connectWs();
    void fetchRealData();
    const timer = setInterval(() => {
      void fetchRealData();
    }, 4000);
    return () => clearInterval(timer);
  }, [session, connectWs, fetchRealData]);

  const handleSelectThread = async (threadId: string) => {
    setSelectedThreadId(threadId);
    realtime.subscribeThread(threadId);
    const res = await getConversationThread(threadId);
    if (res.ok && res.data) {
      onSnapshot(res.data);
      setRunStatus(runStatusFromTrace(res.data.trace?.status));
    }
  };

  const handleDecisionMade = (
    approvalId: string,
    decision: "approved" | "rejected",
    resultText: string,
  ) => {
    if (!selectedThreadId) return;
    setTraceStepsMap((prevMap) => {
      const currentSteps = prevMap[selectedThreadId] || [];
      return {
        ...prevMap,
        [selectedThreadId]: currentSteps.map((step) =>
          step.approvalId === approvalId
            ? {
                ...step,
                actorType:
                  decision === "approved"
                    ? ("human_approved" as const)
                    : ("human_rejected" as const),
                status:
                  decision === "approved"
                    ? ("approved" as const)
                    : ("rejected" as const),
              }
            : step,
        ),
      };
    });
    setRunStatus(decision === "approved" ? "completed" : "denied");
    setSystemAlert(
      decision === "approved"
        ? `Aprobado ${approvalId.slice(0, 8)}… (${resultText})`
        : `Rechazado ${approvalId.slice(0, 8)}… (${resultText})`,
    );
    void fetchRealData();
  };

  const currentSteps =
    (selectedThreadId && traceStepsMap[selectedThreadId]) || [];
  const locked = composerLocked(runStatus);
  const threadStatus = selectedConversation?.trace?.status;
  const effectiveLocked =
    locked ||
    threadStatus === "pending_approval" ||
    threadStatus === "queued" ||
    threadStatus === "generating" ||
    threadStatus === "deciding";

  return (
    <AuthGate
      surface="backoffice"
      title="Entrar como Backoffice"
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
            surfaceLabel="Backoffice"
          />
          <main className="backoffice-container">
            <ConversationList
              conversations={conversations}
              selectedThreadId={selectedThreadId}
              onSelectThread={handleSelectThread}
              onRefresh={() => void fetchRealData()}
            />
            <div className="panel-card">
              <div className="panel-header">
                <span>
                  Hilo: {selectedConversation?.ownerUserId || "—"}{" "}
                  {selectedThreadId
                    ? `(#${selectedThreadId.slice(0, 12)})`
                    : ""}
                </span>
              </div>
              <Chat
                messages={selectedConversation?.messages || []}
                onSendMessage={() => undefined}
                isTyping={runStatus === "busy"}
                systemAlert={systemAlert}
                problemAlert={problemAlert}
                placeholder={
                  effectiveLocked
                    ? composerPlaceholder(
                        threadStatus === "pending_approval"
                          ? "pending_approval"
                          : runStatus,
                      )
                    : "El backoffice observa el hilo; las decisiones se toman en Trazabilidad."
                }
                isRealMode={true}
                disabled={true}
              />
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "1.25rem",
                height: "100%",
              }}
            >
				<div className="panel-card" style={{ minHeight: "120px", padding: "1rem" }}>
					<div className="panel-header"><span>Contexto autorizado</span></div>
					<p style={{ color: "var(--text-muted)", fontSize: ".85rem" }}>
						Esta consola muestra solamente el hilo, su estado y la trazabilidad saneada. No expone perfil, identificadores bancarios ni evidencia de fixtures.
					</p>
				</div>
              <Traceability
                steps={currentSteps}
                isRealMode={true}
                onDecisionMade={handleDecisionMade}
              />
            </div>
          </main>
        </div>
      ) : null}
    </AuthGate>
  );
}
