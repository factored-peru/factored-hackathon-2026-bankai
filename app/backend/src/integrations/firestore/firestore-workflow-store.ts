import type { Firestore } from "@google-cloud/firestore";
import {
	type ActionProposal,
	actionProposalSchema,
	type WorkflowStatus,
} from "../../domain/workflows/contracts.js";
import type { WorkflowStore } from "../../services/ports/workflows.js";

/** Durable ActionProposal documents (ADR 0007 / 0017). */
export class FirestoreWorkflowStore implements WorkflowStore {
	constructor(
		private readonly firestore: Firestore,
		private readonly collection = "workflow_proposals",
	) {}

	async save(proposal: ActionProposal): Promise<void> {
		const parsed = actionProposalSchema.parse(proposal);
		await this.firestore
			.collection(this.collection)
			.doc(parsed.identity.workflowId)
			.set(parsed);
	}

	async get(workflowId: string): Promise<ActionProposal | null> {
		try {
			const document = await this.firestore
				.collection(this.collection)
				.doc(workflowId)
				.get();
			if (!document.exists) return null;
			return actionProposalSchema.parse(document.data());
		} catch {
			return null;
		}
	}

	async updateStatus(
		workflowId: string,
		status: WorkflowStatus,
	): Promise<void> {
		await this.firestore.runTransaction(async (transaction) => {
			const reference = this.firestore
				.collection(this.collection)
				.doc(workflowId);
			const current = await transaction.get(reference);
			if (!current.exists) {
				throw new Error("Workflow not found");
			}
			const proposal = actionProposalSchema.parse(current.data());
			transaction.set(reference, { ...proposal, status });
		});
	}
}
