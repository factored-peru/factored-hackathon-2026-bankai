import type { Firestore } from "@google-cloud/firestore";
import {
	type Clarification,
	clarificationSchema,
} from "../../domain/workflows/contracts.js";
import type { ClarificationStore } from "../../services/ports/workflows.js";

/** Durable workflow clarifications (HITL path; distinct from Valkey pending params). */
export class FirestoreClarificationStore implements ClarificationStore {
	constructor(
		private readonly firestore: Firestore,
		private readonly collection = "workflow_clarifications",
	) {}

	async save(clarification: Clarification): Promise<void> {
		const parsed = clarificationSchema.parse(clarification);
		await this.firestore
			.collection(this.collection)
			.doc(parsed.clarificationId)
			.set(parsed);
	}

	async get(clarificationId: string): Promise<Clarification | null> {
		try {
			const document = await this.firestore
				.collection(this.collection)
				.doc(clarificationId)
				.get();
			if (!document.exists) return null;
			return clarificationSchema.parse(document.data());
		} catch {
			return null;
		}
	}

	async answer(
		clarificationId: string,
		answer: string,
		answeredAt: string,
	): Promise<boolean> {
		return this.firestore.runTransaction(async (transaction) => {
			const reference = this.firestore
				.collection(this.collection)
				.doc(clarificationId);
			const current = await transaction.get(reference);
			if (!current.exists) return false;
			const clarification = clarificationSchema.parse(current.data());
			if (clarification.status !== "pending") return false;
			transaction.set(reference, {
				...clarification,
				answer,
				answeredAt,
				status: "answered",
			});
			return true;
		});
	}
}
