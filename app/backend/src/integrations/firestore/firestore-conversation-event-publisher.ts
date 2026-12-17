import { randomUUID } from "node:crypto";
import type {
	DocumentData,
	Firestore,
	QueryDocumentSnapshot,
} from "@google-cloud/firestore";
import {
	type WebsocketServerEvent,
	websocketServerEventSchema,
} from "../../domain/conversation/contracts.js";
import type { ConversationEventPublisher } from "../../services/ports/conversation.js";

type RealtimeEventDocument = Readonly<{
	tenantId: string;
	eventId: string;
	createdAt: string;
	expireAt: string;
	event: WebsocketServerEvent;
}>;

const DEFAULT_TTL_MS = 60 * 60 * 1000;

/**
 * Multi-instance fan-out for `/v1/realtime` (ADR 0017 / staging matrix).
 * `publish` only writes Firestore; each process that `subscribe`s receives via
 * `onSnapshot`, including the publishing instance.
 */
export class FirestoreConversationEventPublisher
	implements ConversationEventPublisher
{
	private readonly seenEventIds = new Map<string, Set<string>>();

	constructor(
		private readonly firestore: Firestore,
		private readonly collection = "conversation_realtime_events",
		private readonly ttlMs = DEFAULT_TTL_MS,
		private readonly now: () => Date = () => new Date(),
	) {}

	async publish(input: {
		tenantId: string;
		event: WebsocketServerEvent;
	}): Promise<void> {
		const event = websocketServerEventSchema.parse(input.event);
		const created = this.now();
		const document: RealtimeEventDocument = {
			tenantId: input.tenantId,
			eventId: randomUUID(),
			createdAt: created.toISOString(),
			expireAt: new Date(created.getTime() + this.ttlMs).toISOString(),
			event,
		};
		await this.firestore.collection(this.collection).add(document);
	}

	subscribe(
		tenantId: string,
		listener: (event: WebsocketServerEvent) => void,
	): () => void {
		const startedAt = this.now().toISOString();
		const seen = this.seenEventIds.get(tenantId) ?? new Set<string>();
		this.seenEventIds.set(tenantId, seen);

		const unsubscribe = this.firestore
			.collection(this.collection)
			.where("tenantId", "==", tenantId)
			.where("createdAt", ">", startedAt)
			.orderBy("createdAt", "asc")
			.onSnapshot(
				(snapshot) => {
					for (const change of snapshot.docChanges()) {
						if (change.type !== "added") continue;
						const parsed = this.parseDocument(change.doc);
						if (parsed === null) continue;
						if (seen.has(parsed.eventId)) continue;
						seen.add(parsed.eventId);
						if (seen.size > 500) {
							const oldest = seen.values().next().value;
							if (oldest !== undefined) seen.delete(oldest);
						}
						listener(parsed.event);
					}
				},
				() => {
					/* fail closed: drop this instance's live fan-out */
				},
			);

		return () => {
			unsubscribe();
			this.seenEventIds.delete(tenantId);
		};
	}

	private parseDocument(
		document: QueryDocumentSnapshot<DocumentData>,
	): RealtimeEventDocument | null {
		try {
			const data = document.data();
			const event = websocketServerEventSchema.parse(data.event);
			if (
				typeof data.tenantId !== "string" ||
				typeof data.eventId !== "string" ||
				typeof data.createdAt !== "string"
			) {
				return null;
			}
			return {
				tenantId: data.tenantId,
				eventId: data.eventId,
				createdAt: data.createdAt,
				expireAt:
					typeof data.expireAt === "string" ? data.expireAt : data.createdAt,
				event,
			};
		} catch {
			return null;
		}
	}
}
