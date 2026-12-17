import { z } from "zod";
import {
	decisionStateSchema,
	policyDecisionSchema,
} from "../control/contracts.js";
import { proposedToolCallSchema } from "../tools/contracts.js";

export const workflowStatusSchema = z.enum([
	"proposed",
	"waiting_for_clarification",
	"pending_approval",
	"executing",
	"completed",
	"denied",
	"needs_reconciliation",
	"cancelled",
]);
export type WorkflowStatus = z.infer<typeof workflowStatusSchema>;

export const workflowIdentitySchema = z
	.object({
		workflowId: z.string().min(1),
		threadId: z.string().min(1),
		userId: z.string().min(1),
		tenantId: z.string().min(1),
		sessionVersion: z.number().int().nonnegative(),
	})
	.strict();
export type WorkflowIdentity = z.infer<typeof workflowIdentitySchema>;

export const actionProposalSchema = z
	.object({
		identity: workflowIdentitySchema,
		call: proposedToolCallSchema,
		actionHash: z.string().min(1),
		policyDecision: policyDecisionSchema,
		decisionState: decisionStateSchema,
		status: workflowStatusSchema,
		createdAt: z.string().min(1),
	})
	.strict();
export type ActionProposal = z.infer<typeof actionProposalSchema>;

export const approvalSchema = z
	.object({
		approvalId: z.string().min(1),
		workflowId: z.string().min(1),
		actionHash: z.string().min(1),
		policyVersion: z.string().min(1),
		sessionVersion: z.number().int().nonnegative(),
		expiresAt: z.string().min(1),
		consumedAt: z.string().min(1).nullable(),
		decision: z.enum(["pending", "approved", "rejected"]),
	})
	.strict();
export type Approval = z.infer<typeof approvalSchema>;

export const clarificationSchema = z
	.object({
		clarificationId: z.string().min(1),
		workflowId: z.string().min(1),
		threadId: z.string().min(1),
		userId: z.string().min(1),
		tenantId: z.string().min(1),
		sessionVersion: z.number().int().nonnegative(),
		question: z.string().min(1),
		decisionState: decisionStateSchema,
		policyDecision: policyDecisionSchema.nullable(),
		expiresAt: z.string().min(1),
		answeredAt: z.string().min(1).nullable(),
		answer: z.string().min(1).nullable(),
		status: z.enum(["pending", "answered", "expired"]),
	})
	.strict();
export type Clarification = z.infer<typeof clarificationSchema>;
