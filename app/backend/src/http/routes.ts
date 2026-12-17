import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { type Env, env } from "../config/env.js";
import {
	attachmentKindSchema,
	type WebsocketServerEvent,
	websocketClientEventSchema,
} from "../domain/conversation/contracts.js";
import {
	approvalDecisionSchema,
	type DisputeEvidence,
	escalationRequestSchema,
	type TransactionEvidence,
} from "../domain/disputes/contracts.js";
import { errorCodes } from "../domain/error-codes.js";
import { AppError } from "../domain/errors.js";
import type { SessionContext, SessionStore } from "../domain/session.js";
import { supportedLocales } from "../domain/session.js";
import type {
	KgAdminError,
	KgAdminService,
} from "../services/admin/kg-admin-service.js";
import type { ConversationService } from "../services/conversations/conversation-service.js";
import type { DisputeSupportService } from "../services/disputes/dispute-support-service.js";
import type {
	AttachmentStore,
	ConversationEventPublisher,
	DemoActorDirectory,
} from "../services/ports/conversation.js";
import type { SessionAuthService } from "../services/session-auth-service.js";
import type { WorkflowService } from "../services/workflows/workflow-service.js";
import type { AppIntegrations } from "./server.js";

const openApiSpecUrl = new URL("../../specs/openapi.json", import.meta.url);
const asyncApiSpecUrl = new URL("../../specs/asyncapi.json", import.meta.url);

type IntegrationStatus = "disabled" | "ready" | "degraded";

function optionalIntegrationStatus(
	enabled: boolean,
	ready: boolean,
): IntegrationStatus {
	if (!enabled) {
		return "disabled";
	}
	return ready ? "ready" : "degraded";
}

function serviceTokenFromHeader(request: FastifyRequest): string | undefined {
	const header = request.headers.authorization;
	if (header === undefined || !header.startsWith("Bearer ")) {
		return undefined;
	}
	return header.slice("Bearer ".length);
}

function sessionSetCookieHeader(
	cookieName: string,
	sessionId: string,
	options: { crossOrigin: boolean } = { crossOrigin: false },
): string {
	const hostCookie = cookieName.startsWith("__Host-");
	// Local same-site (Next rewrite / localhost) keeps Lax. Staging/prod App
	// Hosting → Cloud Run is cross-site and needs None + Secure.
	const sameSite = options.crossOrigin || hostCookie ? "None" : "Lax";
	const secure =
		hostCookie || options.crossOrigin || sameSite === "None" ? "; Secure" : "";
	return `${cookieName}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=${sameSite}${secure}`;
}

function clearSessionCookieHeader(
	cookieName: string,
	options: { crossOrigin: boolean } = { crossOrigin: false },
): string {
	const hostCookie = cookieName.startsWith("__Host-");
	const sameSite = options.crossOrigin || hostCookie ? "None" : "Lax";
	const secure =
		hostCookie || options.crossOrigin || sameSite === "None" ? "; Secure" : "";
	return `${cookieName}=; Path=/; HttpOnly; SameSite=${sameSite}${secure}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

function tokensMatch(actual: string, expected: string): boolean {
	const actualBuffer = Buffer.from(actual);
	const expectedBuffer = Buffer.from(expected);
	return (
		actualBuffer.length === expectedBuffer.length &&
		timingSafeEqual(actualBuffer, expectedBuffer)
	);
}

/** Retained for future S2S routes (ADR 0003). No product path applies it after items removal. */
export function requireServiceToken(
	request: FastifyRequest,
	runtimeEnv: Env,
): void {
	if (runtimeEnv.SERVICE_TOKEN.length === 0) {
		return;
	}
	const token = serviceTokenFromHeader(request);
	if (token === undefined) {
		throw new AppError(errorCodes.CREDENTIALS_MISSING);
	}
	if (!tokensMatch(token, runtimeEnv.SERVICE_TOKEN)) {
		throw new AppError(errorCodes.CREDENTIALS_INVALID_OR_EXPIRED);
	}
}

export type DisputeHttpRuntime = Readonly<{
	auth: SessionAuthService;
	support: DisputeSupportService;
}>;

export type ConversationHttpRuntime = Readonly<{
	sessions: SessionStore;
	demoActors?: DemoActorDirectory;
	demoFixtures?: Readonly<{
		transactionId: string;
		disputeId: string;
		caseId: string;
	}>;
	conversations: ConversationService;
	attachments: AttachmentStore;
	/** Control-plane HITL store; when set, approval decisions resolve here first. */
	workflows?: WorkflowService;
	demoAttachmentUpload?: {
		upload(input: {
			attachmentId: string;
			session: SessionContext;
			mediaType: string;
			content: Uint8Array;
		}): Promise<unknown | null>;
	};
	publisher: ConversationEventPublisher;
}>;

function cookieValue(
	request: FastifyRequest,
	name: string,
): string | undefined {
	const header = request.headers.cookie;
	if (!header) return undefined;
	for (const item of header.split(";")) {
		const [key, ...value] = item.trim().split("=");
		if (key === name) return value.join("=");
	}
	return undefined;
}

async function requireSession(
	request: FastifyRequest,
	runtime: DisputeHttpRuntime | undefined,
	runtimeEnv: Env,
): Promise<SessionContext> {
	if (!runtime) throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
	const sessionId = cookieValue(request, runtimeEnv.SESSION_COOKIE_NAME);
	if (!sessionId) throw new AppError(errorCodes.CREDENTIALS_MISSING);
	const session = await runtime.auth.resolve(sessionId);
	if (!session) throw new AppError(errorCodes.CREDENTIALS_INVALID_OR_EXPIRED);
	return session;
}

function sendDisputeResult<T>(
	result:
		| Awaited<ReturnType<DisputeSupportService["transaction"]>>
		| Awaited<ReturnType<DisputeSupportService["dispute"]>>
		| Awaited<ReturnType<DisputeSupportService["case"]>>
		| Awaited<ReturnType<DisputeSupportService["requestEscalation"]>>
		| Awaited<ReturnType<DisputeSupportService["decideEscalation"]>>,
): T {
	if (result.status === "ok") return result.value as T;
	if (result.status === "not_found")
		throw new AppError(errorCodes.RESOURCE_STATE_CONFLICT);
	if (result.status === "forbidden")
		throw new AppError(errorCodes.INSUFFICIENT_SCOPE);
	throw new AppError(errorCodes.RESOURCE_STATE_CONFLICT);
}

function requireDisputeRuntime(
	runtime: DisputeHttpRuntime | undefined,
): DisputeHttpRuntime {
	if (!runtime) throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
	return runtime;
}

async function requireConversationSession(
	request: FastifyRequest,
	runtime: ConversationHttpRuntime | undefined,
	runtimeEnv: Env,
): Promise<SessionContext> {
	if (!runtime) throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
	const sessionId = cookieValue(request, runtimeEnv.SESSION_COOKIE_NAME);
	if (!sessionId) throw new AppError(errorCodes.CREDENTIALS_MISSING);
	const session = await runtime.sessions.get(sessionId);
	if (!session) throw new AppError(errorCodes.CREDENTIALS_INVALID_OR_EXPIRED);
	return session;
}

function originAllowed(request: FastifyRequest, runtimeEnv: Env): boolean {
	const origin = request.headers.origin;
	const allowed = runtimeEnv.CORS_ALLOWED_ORIGINS.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
	return typeof origin === "string" && allowed.includes(origin);
}

function requireBackoffice(session: SessionContext): void {
	if (!session.roles.includes("backoffice")) {
		throw new AppError(errorCodes.INSUFFICIENT_SCOPE);
	}
}

function mapKgAdminError(error: unknown): never {
	if (error && typeof error === "object" && "code" in error) {
		const code = (error as KgAdminError).code;
		if (code === "not_found")
			throw new AppError(errorCodes.RESOURCE_STATE_CONFLICT);
		if (code === "forbidden") throw new AppError(errorCodes.INSUFFICIENT_SCOPE);
		if (code === "invalid")
			throw new AppError(errorCodes.SCHEMA_VALIDATION_FAILED);
		if (code === "conflict")
			throw new AppError(errorCodes.RESOURCE_STATE_CONFLICT);
	}
	throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
}

export function registerRoutes(
	app: FastifyInstance,
	runtimeEnv: Env = env,
	integrations?: AppIntegrations,
	disputeRuntime?: DisputeHttpRuntime,
	conversationRuntime?: ConversationHttpRuntime,
	kgAdminService: KgAdminService | null = null,
): void {
	app.get("/openapi.json", async () => Bun.file(openApiSpecUrl).json());
	app.get("/asyncapi.json", async () => Bun.file(asyncApiSpecUrl).json());

	app.get("/v1/health/live", async () => ({
		status: "ok",
		service: runtimeEnv.APP_NAME,
	}));

	app.get("/v1/health/ready", async () => {
		// Process-local scaffold store removed; keep storeReady for client compatibility.
		const storeReady = true;
		const databaseReady =
			runtimeEnv.DATABASE_ENABLED && integrations
				? await integrations.database.isReady()
				: true;
		const bucketReady =
			runtimeEnv.BUCKET_ENABLED && integrations
				? await integrations.bucket.isReady()
				: true;
		const cacheReady =
			runtimeEnv.CACHE_ENABLED && integrations
				? await integrations.cache.isReady()
				: true;
		const sessionReady = runtimeEnv.SESSION_STORE_ENABLED
			? (integrations?.session?.isReady() ?? false)
			: true;
		const ready =
			storeReady && databaseReady && bucketReady && cacheReady && sessionReady;

		return {
			status: ready ? "ok" : "degraded",
			service: runtimeEnv.APP_NAME,
			details: {
				environment: runtimeEnv.APP_ENV,
				storeReady,
				database: optionalIntegrationStatus(
					runtimeEnv.DATABASE_ENABLED,
					databaseReady,
				),
				bucket: optionalIntegrationStatus(
					runtimeEnv.BUCKET_ENABLED,
					bucketReady,
				),
				cache: optionalIntegrationStatus(runtimeEnv.CACHE_ENABLED, cacheReady),
				session: optionalIntegrationStatus(
					runtimeEnv.SESSION_STORE_ENABLED,
					sessionReady,
				),
			},
		};
	});

	app.post("/v1/sessions", async (request, reply) => {
		if (!disputeRuntime) throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		const token = serviceTokenFromHeader(request);
		if (!token) throw new AppError(errorCodes.CREDENTIALS_MISSING);
		const body = (request.body ?? {}) as { locale?: unknown };
		const locale =
			typeof body.locale === "string" && supportedLocales.includes(body.locale as (typeof supportedLocales)[number])
				? (body.locale as (typeof supportedLocales)[number])
				: "es-PE";
		let session: SessionContext;
		try {
			session = await disputeRuntime.auth.create(token, locale);
		} catch (cause) {
			const message = cause instanceof Error ? cause.message : "";
			if (
				message.startsWith("firebase_") ||
				message.includes("demo_sessions_do_not_accept_identity_tokens")
			) {
				throw new AppError(errorCodes.CREDENTIALS_INVALID_OR_EXPIRED);
			}
			throw cause;
		}
		reply.header(
			"Set-Cookie",
			sessionSetCookieHeader(
				runtimeEnv.SESSION_COOKIE_NAME,
				session.sessionId,
				{ crossOrigin: runtimeEnv.APP_ENV !== "dev" },
			),
		);
		return reply.code(201).send({ status: "created" });
	});

	app.patch("/v1/me/preferences", async (request) => {
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		const body = request.body as { locale?: unknown };
		if (
			typeof body?.locale !== "string" ||
			!supportedLocales.includes(body.locale as (typeof supportedLocales)[number])
		) {
			throw new AppError(errorCodes.SCHEMA_VALIDATION_FAILED);
		}
		const updated = await disputeRuntime?.auth.updateLocale(
			session.sessionId,
			body.locale as (typeof supportedLocales)[number],
		);
		if (!updated) throw new AppError(errorCodes.CREDENTIALS_INVALID_OR_EXPIRED);
		return { locale: updated.preferredLocale };
	});

	app.delete("/v1/sessions/current", async (request, reply) => {
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		await conversationRuntime?.sessions.revoke(
			session.sessionId,
			"user_logout",
		);
		reply.header(
			"Set-Cookie",
			clearSessionCookieHeader(runtimeEnv.SESSION_COOKIE_NAME, {
				crossOrigin: runtimeEnv.APP_ENV !== "dev",
			}),
		);
		return reply.code(204).send();
	});

	app.get("/v1/transactions/:transactionId", async (request) => {
		const session = await requireSession(request, disputeRuntime, runtimeEnv);
		const params = request.params as { transactionId: string };
		const evidence = sendDisputeResult<TransactionEvidence>(
			await requireDisputeRuntime(disputeRuntime).support.transaction(
				session,
				params.transactionId,
			),
		);
		const {
			tenantId: _tenantId,
			ownerUserId: _ownerUserId,
			...publicEvidence
		} = evidence;
		return publicEvidence;
	});

	app.get("/v1/disputes/:disputeId", async (request) => {
		const session = await requireSession(request, disputeRuntime, runtimeEnv);
		const params = request.params as { disputeId: string };
		const evidence = sendDisputeResult<DisputeEvidence>(
			await requireDisputeRuntime(disputeRuntime).support.dispute(
				session,
				params.disputeId,
			),
		);
		const {
			tenantId: _tenantId,
			ownerUserId: _ownerUserId,
			...publicEvidence
		} = evidence;
		return publicEvidence;
	});

	app.get("/v1/dispute-cases/:caseId", async (request) => {
		const session = await requireSession(request, disputeRuntime, runtimeEnv);
		const params = request.params as { caseId: string };
		return sendDisputeResult(
			await requireDisputeRuntime(disputeRuntime).support.case(
				session,
				params.caseId,
			),
		);
	});

	app.post("/v1/dispute-cases/:caseId/escalations", async (request) => {
		const session = await requireSession(request, disputeRuntime, runtimeEnv);
		const params = request.params as { caseId: string };
		const body = escalationRequestSchema.parse({
			...(request.body as object),
			caseId: params.caseId,
		});
		return sendDisputeResult(
			await requireDisputeRuntime(disputeRuntime).support.requestEscalation(
				session,
				body,
			),
		);
	});

	app.post("/v1/approvals/:approvalId/decisions", async (request) => {
		const params = request.params as { approvalId: string };
		const body = approvalDecisionSchema.parse(request.body);

		// Prefer conversation session (demo chat / control plane); fall back to dispute auth.
		const session = conversationRuntime
			? await requireConversationSession(
					request,
					conversationRuntime,
					runtimeEnv,
				)
			: await requireSession(request, disputeRuntime, runtimeEnv);

		if (conversationRuntime?.workflows) {
			const decided = await conversationRuntime.workflows.operatorDecide({
				approvalId: params.approvalId,
				decision: body.decision,
				operator: session,
			});
			if (decided.status === "forbidden") {
				throw new AppError(errorCodes.INSUFFICIENT_SCOPE);
			}
			if (decided.status === "invalid") {
				throw new AppError(errorCodes.RESOURCE_STATE_CONFLICT);
			}
			if (decided.status === "not_found") {
				throw new AppError(errorCodes.RESOURCE_STATE_CONFLICT);
			}
			if (decided.status === "ok") {
				const hitl = await conversationRuntime.conversations.completeHitl({
					session,
					threadId: decided.threadId,
					approvalId: params.approvalId,
					decision: body.decision,
				});
				return {
					case: {
						caseId: `hitl:${decided.threadId}`,
						threadId: hitl.threadId,
						status: body.decision === "approved" ? "escalated" : "denied",
						approvalId: params.approvalId,
						source: "control_plane",
						traceStatus: hitl.status,
					},
					// Approval changes the workflow only. A banking action requires a
					// separately implemented, policy-approved execution integration.
					action: null,
				};
			}
		}

		return sendDisputeResult(
			await requireDisputeRuntime(disputeRuntime).support.decideEscalation(
				session,
				params.approvalId,
				body,
			),
		);
	});

	app.get("/v1/demo/actors", async () => {
		if (!runtimeEnv.DEMO_AUTH_ENABLED || !conversationRuntime)
			throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		return conversationRuntime.demoActors?.list();
	});

	app.get("/v1/demo/fixtures", async () => {
		if (!runtimeEnv.DEMO_AUTH_ENABLED || !conversationRuntime)
			throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		return conversationRuntime.demoFixtures;
	});

	app.post("/v1/demo/sessions", async (request, reply) => {
		if (!runtimeEnv.DEMO_AUTH_ENABLED || !conversationRuntime)
			throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		const body = request.body as { actorId?: unknown };
		if (typeof body?.actorId !== "string")
			throw new AppError(errorCodes.SCHEMA_VALIDATION_FAILED);
		const actor = await conversationRuntime.demoActors?.resolve(body.actorId);
		if (!actor) throw new AppError(errorCodes.CREDENTIALS_INVALID_OR_EXPIRED);
		const session = await conversationRuntime.sessions.create({
			...actor,
			scopes: ["dispute:read"],
		});
		reply.header(
			"Set-Cookie",
			sessionSetCookieHeader(
				runtimeEnv.SESSION_COOKIE_NAME,
				session.sessionId,
				{ crossOrigin: runtimeEnv.APP_ENV !== "dev" },
			),
		);
		return reply
			.code(201)
			.send({ status: "created", role: actor.roles[0] ?? "customer" });
	});

	app.get("/v1/me", async (request) => {
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		return {
			userId: session.userId,
			tenantId: session.tenantId,
			roles: session.roles,
			capabilities: session.capabilities,
			sessionVersion: session.sessionVersion,
			locale: session.preferredLocale,
		};
	});

	app.get("/v1/admin/kg/current", async (request) => {
		if (!kgAdminService) throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		requireBackoffice(session);
		try {
			return await kgAdminService.current();
		} catch (error) {
			mapKgAdminError(error);
		}
	});

	app.get("/v1/admin/kg/versions", async (request) => {
		if (!kgAdminService) throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		requireBackoffice(session);
		return { versions: await kgAdminService.versions() };
	});

	app.get("/v1/admin/kg/diff", async (request) => {
		if (!kgAdminService) throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		requireBackoffice(session);
		const query = request.query as { from?: unknown; to?: unknown };
		if (typeof query.from !== "string" || typeof query.to !== "string") {
			throw new AppError(errorCodes.SCHEMA_VALIDATION_FAILED);
		}
		try {
			return await kgAdminService.diff({ from: query.from, to: query.to });
		} catch (error) {
			mapKgAdminError(error);
		}
	});

	app.post("/v1/admin/kg/promote", async (request) => {
		if (!kgAdminService) throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		requireBackoffice(session);
		const body = request.body as { run_id?: unknown };
		if (typeof body?.run_id !== "string") {
			throw new AppError(errorCodes.SCHEMA_VALIDATION_FAILED);
		}
		try {
			return await kgAdminService.promote(body.run_id);
		} catch (error) {
			mapKgAdminError(error);
		}
	});

	app.post("/v1/admin/kg/rollback", async (request) => {
		if (!kgAdminService) throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		requireBackoffice(session);
		const body = request.body as { to_run_id?: unknown };
		if (typeof body?.to_run_id !== "string") {
			throw new AppError(errorCodes.SCHEMA_VALIDATION_FAILED);
		}
		try {
			return await kgAdminService.rollback(body.to_run_id);
		} catch (error) {
			mapKgAdminError(error);
		}
	});

	app.get("/v1/conversations", async (request) => {
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		return conversationRuntime?.conversations.list(session);
	});

	app.get("/v1/conversations/:threadId", async (request) => {
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		const threadId = (request.params as { threadId: string }).threadId;
		const snapshot = await conversationRuntime?.conversations.get(
			session,
			threadId,
		);
		if (!snapshot) throw new AppError(errorCodes.RESOURCE_STATE_CONFLICT);
		return snapshot;
	});

	app.post("/v1/uploads", async (request, reply) => {
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		const body = request.body as {
			kind?: unknown;
			mediaType?: unknown;
			byteSize?: unknown;
			filename?: unknown;
		};
		const kind = attachmentKindSchema.parse(body.kind);
		if (
			typeof body.mediaType !== "string" ||
			typeof body.filename !== "string" ||
			typeof body.byteSize !== "number" ||
			body.byteSize > runtimeEnv.CHAT_MAX_ATTACHMENT_BYTES
		)
			throw new AppError(errorCodes.SCHEMA_VALIDATION_FAILED);
		const result = await conversationRuntime?.attachments.create({
			session,
			kind,
			mediaType: body.mediaType,
			byteSize: body.byteSize,
			filename: body.filename,
		});
		return reply.code(201).send(result);
	});

	app.post("/v1/uploads/:attachmentId/complete", async (request) => {
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		const attachmentId = (request.params as { attachmentId: string })
			.attachmentId;
		const result = await conversationRuntime?.attachments.complete({
			attachmentId,
			session,
		});
		if (!result) throw new AppError(errorCodes.RESOURCE_STATE_CONFLICT);
		return result;
	});

	app.put("/v1/demo/uploads/:attachmentId", async (request) => {
		const session = await requireConversationSession(
			request,
			conversationRuntime,
			runtimeEnv,
		);
		if (
			!runtimeEnv.DEMO_AUTH_ENABLED ||
			!conversationRuntime?.demoAttachmentUpload
		)
			throw new AppError(errorCodes.DEPENDENCY_UNAVAILABLE);
		const attachmentId = (request.params as { attachmentId: string })
			.attachmentId;
		const content = request.body;
		const mediaType = request.headers["content-type"];
		if (!(content instanceof Uint8Array) || typeof mediaType !== "string")
			throw new AppError(errorCodes.SCHEMA_VALIDATION_FAILED);
		const result = await conversationRuntime.demoAttachmentUpload.upload({
			attachmentId,
			session,
			mediaType,
			content,
		});
		if (!result) throw new AppError(errorCodes.RESOURCE_STATE_CONFLICT);
		return result;
	});

	app.get("/v1/realtime", { websocket: true }, async (socket, request) => {
		if (
			!runtimeEnv.REALTIME_ENABLED ||
			!conversationRuntime ||
			!originAllowed(request, runtimeEnv)
		)
			return socket.close(1008, "unauthorized");
		let session: SessionContext;
		try {
			session = await requireConversationSession(
				request,
				conversationRuntime,
				runtimeEnv,
			);
		} catch {
			return socket.close(1008, "unauthorized");
		}
		const send = (value: WebsocketServerEvent) =>
			socket.send(JSON.stringify(value));
		send({
			type: "session.ready",
			threadId: null,
			traceId: null,
			revision: null,
			payload: { userId: session.userId, roles: session.roles },
		});
		const unsubscribe = conversationRuntime.publisher.subscribe(
			session.tenantId,
			(outbound) => {
				if (outbound.threadId === null) {
					send(outbound);
					return;
				}
				void conversationRuntime.conversations
					.get(session, outbound.threadId)
					.then((snapshot) => {
						if (snapshot) send(outbound);
					});
			},
		);
		socket.on("message", async (raw) => {
			const parsed = websocketClientEventSchema.safeParse(
				JSON.parse(raw.toString()),
			);
			if (!parsed.success)
				return send({
					type: "problem",
					threadId: null,
					traceId: null,
					revision: null,
					payload: { code: "SVC-CORE-1002" },
				});
			if (parsed.data.type === "conversation.subscribe") {
				const snapshot = await conversationRuntime.conversations.get(
					session,
					parsed.data.threadId,
				);
				return send({
					type: "conversation.snapshot",
					threadId: parsed.data.threadId,
					traceId: snapshot?.trace.traceId ?? null,
					revision: snapshot?.revision ?? null,
					payload: snapshot,
				});
			}
			try {
				const snapshot = await conversationRuntime.conversations.send({
					session,
					...(parsed.data.threadId === undefined
						? {}
						: { threadId: parsed.data.threadId }),
					clientMessageId: parsed.data.clientMessageId,
					...(parsed.data.text === undefined ? {} : { text: parsed.data.text }),
					attachmentIds: parsed.data.attachmentIds,
					traceId: request.id,
				});
				send({
					type: "conversation.snapshot",
					threadId: snapshot.threadId,
					traceId: snapshot.trace.traceId,
					revision: snapshot.revision,
					payload: snapshot,
				});
			} catch (error) {
				const reason =
					error instanceof Error ? error.message : "conversation_send_failed";
				const code =
					reason === "conversation_pending_approval"
						? "SVC-CORE-4005"
						: reason === "conversation_busy"
							? "SVC-CORE-4004"
							: "SVC-CORE-4003";
				send({
					type: "problem",
					threadId: parsed.data.threadId ?? null,
					traceId: request.id,
					revision: null,
					payload: { code, reason },
				});
			}
		});
		socket.on("close", unsubscribe);
	});
}
