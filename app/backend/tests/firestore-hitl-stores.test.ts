import { describe, expect, test } from "bun:test";
import type {
	ActionProposal,
	Approval,
	Clarification,
} from "../src/domain/workflows/contracts.js";
import { FirestoreApprovalStore } from "../src/integrations/firestore/firestore-approval-store.js";
import { FirestoreClarificationStore } from "../src/integrations/firestore/firestore-clarification-store.js";
import { FirestoreConversationEventPublisher } from "../src/integrations/firestore/firestore-conversation-event-publisher.js";
import { FirestoreWorkflowStore } from "../src/integrations/firestore/firestore-workflow-store.js";

type DocSnap = { exists: boolean; data: () => unknown };

/** Minimal Firestore stand-in with transactional CAS for HITL stores. */
class MemoryFirestore {
	readonly docs = new Map<string, unknown>();
	readonly collections = new Map<string, Map<string, unknown>>();
	private autoId = 0;
	private readonly listeners = new Map<
		string,
		Set<
			(snap: {
				docChanges: () => Array<{ type: string; doc: QueryDoc }>;
			}) => void
		>
	>();

	collection(name: string) {
		let bag = this.collections.get(name);
		if (bag === undefined) {
			bag = new Map();
			this.collections.set(name, bag);
		}
		const self = this;
		return {
			doc(id: string) {
				const key = `${name}/${id}`;
				return {
					async get(): Promise<DocSnap> {
						const data = self.docs.get(key);
						return {
							exists: data !== undefined,
							data: () => data,
						};
					},
					async set(value: unknown) {
						self.docs.set(key, value);
						bag.set(id, value);
					},
				};
			},
			async add(value: unknown) {
				const id = `auto-${++self.autoId}`;
				bag.set(id, value);
				self.docs.set(`${name}/${id}`, value);
				self.emitAdded(name, id, value);
				return { id };
			},
			where(field: string, _op: string, value: unknown) {
				return self.query(name, [{ field, value }]);
			},
		};
	}

	private query(
		name: string,
		filters: Array<{ field: string; value: unknown }>,
	) {
		const self = this;
		const chain = {
			where(field: string, _op: string, value: unknown) {
				return self.query(name, [...filters, { field, value }]);
			},
			orderBy() {
				return chain;
			},
			onSnapshot(
				onNext: (snap: {
					docChanges: () => Array<{ type: string; doc: QueryDoc }>;
				}) => void,
			) {
				const key = name;
				const set = self.listeners.get(key) ?? new Set();
				set.add(onNext);
				self.listeners.set(key, set);
				return () => {
					set.delete(onNext);
				};
			},
		};
		return chain;
	}

	private emitAdded(name: string, id: string, value: unknown) {
		const listeners = this.listeners.get(name);
		if (!listeners) return;
		const doc: QueryDoc = {
			id,
			data: () => value,
		};
		const snap = {
			docChanges: () => [{ type: "added", doc }],
		};
		for (const listener of listeners) listener(snap);
	}

	async runTransaction<T>(
		fn: (tx: {
			get: (ref: { get: () => Promise<DocSnap> }) => Promise<DocSnap>;
			set: (
				ref: { set: (value: unknown) => Promise<void> },
				value: unknown,
			) => void;
		}) => Promise<T>,
	): Promise<T> {
		const pending = new Map<object, unknown>();
		const tx = {
			get: async (ref: { get: () => Promise<DocSnap> }) => ref.get(),
			set: (
				ref: { set: (value: unknown) => Promise<void> },
				value: unknown,
			) => {
				pending.set(ref, value);
			},
		};
		const result = await fn(tx);
		for (const [ref, value] of pending) {
			await (ref as { set: (value: unknown) => Promise<void> }).set(value);
		}
		return result;
	}
}

type QueryDoc = { id: string; data: () => unknown };

const proposal: ActionProposal = {
	identity: {
		workflowId: "wf-1",
		threadId: "thread-1",
		userId: "user-1",
		tenantId: "demo-bankai",
		sessionVersion: 1,
	},
	call: {
		toolId: "escalation.request",
		version: "1",
		arguments: { caseId: "case-1" },
		idempotencyKey: "idem-1",
	},
	actionHash: "hash-1",
	policyDecision: {
		outcome: "REQUIRE_APPROVAL",
		decisionId: "d-1",
		policyId: "p-1",
		policyVersion: "1",
		riskLevel: "medium",
		reasons: ["human_review"],
	},
	decisionState: {
		intent: "escalate",
		actorRole: "customer",
		tenantScope: "self",
		requestedTool: "escalation.request",
		riskLevel: "medium",
		policyFlags: [],
		accountVerified: true,
		amountBucket: null,
		evidenceQuality: "none",
		opaqueHandles: [],
		provenance: [],
	},
	status: "pending_approval",
	createdAt: "2026-10-06T00:00:00.000Z",
};

const approval: Approval = {
	approvalId: "ap-1",
	workflowId: "wf-1",
	actionHash: "hash-1",
	policyVersion: "1",
	sessionVersion: 1,
	expiresAt: "2026-10-06T01:00:00.000Z",
	consumedAt: null,
	decision: "pending",
};

const clarification: Clarification = {
	clarificationId: "cl-1",
	workflowId: "wf-1",
	threadId: "thread-1",
	userId: "user-1",
	tenantId: "demo-bankai",
	sessionVersion: 1,
	question: "clarify_period",
	decisionState: proposal.decisionState,
	policyDecision: null,
	expiresAt: "2026-10-06T01:00:00.000Z",
	answeredAt: null,
	answer: null,
	status: "pending",
};

describe("Firestore HITL stores", () => {
	test("workflow save/get/updateStatus", async () => {
		const firestore = new MemoryFirestore();
		const store = new FirestoreWorkflowStore(firestore as never);
		await store.save(proposal);
		expect(await store.get("wf-1")).toMatchObject({
			status: "pending_approval",
		});
		await store.updateStatus("wf-1", "completed");
		expect((await store.get("wf-1"))?.status).toBe("completed");
	});

	test("approval decide then consume is CAS", async () => {
		const firestore = new MemoryFirestore();
		const store = new FirestoreApprovalStore(firestore as never);
		await store.save(approval);
		expect(await store.decide("ap-1", "approved")).toBe(true);
		expect(await store.decide("ap-1", "rejected")).toBe(false);
		expect(await store.consume("ap-1", "2026-10-06T00:05:00.000Z")).toBe(true);
		expect(await store.consume("ap-1", "2026-10-06T00:06:00.000Z")).toBe(false);
	});

	test("clarification answer is CAS", async () => {
		const firestore = new MemoryFirestore();
		const store = new FirestoreClarificationStore(firestore as never);
		await store.save(clarification);
		expect(
			await store.answer("cl-1", "2026-01", "2026-10-06T00:02:00.000Z"),
		).toBe(true);
		expect(
			await store.answer("cl-1", "again", "2026-10-06T00:03:00.000Z"),
		).toBe(false);
		expect((await store.get("cl-1"))?.status).toBe("answered");
	});
});

describe("FirestoreConversationEventPublisher", () => {
	test("publish fans out to subscribed tenant listeners", async () => {
		const firestore = new MemoryFirestore();
		const publisher = new FirestoreConversationEventPublisher(
			firestore as never,
			"conversation_realtime_events",
			60_000,
			() => new Date("2026-10-06T00:00:00.000Z"),
		);
		const received: string[] = [];
		const unsubscribe = publisher.subscribe("demo-bankai", (event) => {
			received.push(event.type);
		});
		await publisher.publish({
			tenantId: "demo-bankai",
			event: {
				type: "hitl.created",
				threadId: "thread-1",
				traceId: "trace-1",
				revision: 1,
				payload: { approvalId: "ap-1", status: "pending_approval" },
			},
		});
		expect(received).toEqual(["hitl.created"]);
		unsubscribe();
	});
});
