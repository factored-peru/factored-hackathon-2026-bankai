import type { Firestore } from "@google-cloud/firestore";
import {
	type Approval,
	approvalSchema,
} from "../../domain/workflows/contracts.js";
import type { ApprovalStore } from "../../services/ports/workflows.js";

/** Durable HITL approvals with CAS decide/consume (ADR 0007 / 0017). */
export class FirestoreApprovalStore implements ApprovalStore {
	constructor(
		private readonly firestore: Firestore,
		private readonly collection = "hitl_approvals",
	) {}

	async save(approval: Approval): Promise<void> {
		const parsed = approvalSchema.parse(approval);
		await this.firestore
			.collection(this.collection)
			.doc(parsed.approvalId)
			.set(parsed);
	}

	async get(approvalId: string): Promise<Approval | null> {
		try {
			const document = await this.firestore
				.collection(this.collection)
				.doc(approvalId)
				.get();
			if (!document.exists) return null;
			return approvalSchema.parse(document.data());
		} catch {
			return null;
		}
	}

	async consume(approvalId: string, consumedAt: string): Promise<boolean> {
		return this.firestore.runTransaction(async (transaction) => {
			const reference = this.firestore
				.collection(this.collection)
				.doc(approvalId);
			const current = await transaction.get(reference);
			if (!current.exists) return false;
			const approval = approvalSchema.parse(current.data());
			if (approval.consumedAt !== null || approval.decision !== "approved") {
				return false;
			}
			transaction.set(reference, { ...approval, consumedAt });
			return true;
		});
	}

	async decide(
		approvalId: string,
		decision: "approved" | "rejected",
	): Promise<boolean> {
		return this.firestore.runTransaction(async (transaction) => {
			const reference = this.firestore
				.collection(this.collection)
				.doc(approvalId);
			const current = await transaction.get(reference);
			if (!current.exists) return false;
			const approval = approvalSchema.parse(current.data());
			if (approval.decision !== "pending" || approval.consumedAt !== null) {
				return false;
			}
			transaction.set(reference, { ...approval, decision });
			return true;
		});
	}
}
