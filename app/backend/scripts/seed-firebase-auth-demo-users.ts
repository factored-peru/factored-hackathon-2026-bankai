#!/usr/bin/env bun
/**
 * Provision Firebase Auth demo users (client/operator) + Firestore user_profiles
 * keyed by Firebase UID. Client binding uses the recommended BigQuery cohort
 * customer (transactions + complaints), not a synthetic fixture id.
 * Passwords from env only — never commit them. Never log customer IDs.
 *
 *   FIREBASE_DEMO_CLIENT_PASSWORD=... FIREBASE_DEMO_OPERATOR_PASSWORD=... \
 *   DEMO_ACTOR_HMAC_KEY=... \
 *     bun scripts/seed-firebase-auth-demo-users.ts --execute
 *
 * Default is --dry-run.
 */
import { BigQuery } from "@google-cloud/bigquery";
import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { Firestore } from "@google-cloud/firestore";
import { BigQueryDemoActorDirectory } from "../src/integrations/bigquery/bigquery-demo-actor-directory.js";
import { FirestoreUserProfileStore } from "../src/integrations/firestore/firestore-user-profile-store.js";
import {
	DEMO_TENANT_ID,
	identityDocId,
} from "../src/integrations/identity/demo-identity-seed.js";

const CLIENT_EMAIL = "cliente@demo.bankai";
const OPERATOR_EMAIL = "operador@demo.bankai";

const customerCapabilities = [
	"dispute.read",
	"dispute.transaction.read",
	"dispute.escalation.request",
	"conversation:write",
] as const;

const backofficeCapabilities = [
	"dispute.read",
	"dispute.transaction.read",
	"conversation:read:any",
	"dispute.escalation.decide",
] as const;

function parseArgs(argv: string[]) {
	let execute = false;
	for (const arg of argv) {
		if (arg === "--dry-run") execute = false;
		else if (arg === "--execute") execute = true;
		else if (arg === "--help" || arg === "-h") {
			console.error(
				"usage: bun scripts/seed-firebase-auth-demo-users.ts [--dry-run|--execute]",
			);
			process.exit(2);
		}
	}
	return { execute };
}

async function ensureUser(input: {
	email: string;
	password: string;
	displayName: string;
	role: "client" | "operator";
}): Promise<string> {
	const auth = getAuth();
	try {
		const existing = await auth.getUserByEmail(input.email);
		await auth.setCustomUserClaims(existing.uid, {
			role: input.role,
			tenantId: DEMO_TENANT_ID,
		});
		if (input.password.length > 0) {
			await auth.updateUser(existing.uid, { password: input.password });
		}
		return existing.uid;
	} catch {
		const created = await auth.createUser({
			email: input.email,
			password: input.password,
			displayName: input.displayName,
			emailVerified: true,
			disabled: false,
		});
		await auth.setCustomUserClaims(created.uid, {
			role: input.role,
			tenantId: DEMO_TENANT_ID,
		});
		return created.uid;
	}
}

/**
 * Resolves the recommended cohort customer id (first list entry with a binding).
 * Returns null when the cohort is empty; never logs the id.
 */
async function resolveRecommendedCohortCustomerId(project: string): Promise<{
	customerId: string;
	actorId: string;
} | null> {
	const dataset = process.env.BIGQUERY_DATASET?.trim() || "hackathon";
	const hmac = process.env.DEMO_ACTOR_HMAC_KEY?.trim();
	if (!hmac) {
		throw new Error(
			"DEMO_ACTOR_HMAC_KEY is required to bind Firebase client to BigQuery cohort",
		);
	}
	const directory = new BigQueryDemoActorDirectory(
		new BigQuery({ projectId: project }),
		project,
		dataset,
		hmac,
	);
	const listed = await directory.list();
	const recommended =
		listed.find((item) => item.role === "customer" && item.recommended) ??
		listed.find((item) => item.role === "customer");
	if (!recommended) return null;
	const customerId = await directory.customerIdForActor(recommended.actorId);
	if (!customerId) return null;
	return { customerId, actorId: recommended.actorId };
}

async function main(): Promise<void> {
	const { execute } = parseArgs(process.argv.slice(2));
	const project =
		process.env.FIREBASE_PROJECT_ID?.trim() ||
		process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
		"factored-hackathon";

	const plan = {
		project,
		tenantId: DEMO_TENANT_ID,
		users: [
			{ email: CLIENT_EMAIL, role: "client" as const },
			{ email: OPERATOR_EMAIL, role: "operator" as const },
		],
		bindingSource: "bigquery-cohort" as const,
		containsSourceValues: false,
	};

	if (!execute) {
		process.stdout.write(`${JSON.stringify({ mode: "dry-run", ...plan }, null, 2)}\n`);
		return;
	}

	const clientPassword = process.env.FIREBASE_DEMO_CLIENT_PASSWORD?.trim() ?? "";
	const operatorPassword =
		process.env.FIREBASE_DEMO_OPERATOR_PASSWORD?.trim() ?? "";
	if (clientPassword.length < 8 || operatorPassword.length < 8) {
		throw new Error(
			"FIREBASE_DEMO_CLIENT_PASSWORD and FIREBASE_DEMO_OPERATOR_PASSWORD (min 8) required for --execute",
		);
	}

	const cohort = await resolveRecommendedCohortCustomerId(project);
	if (!cohort) {
		throw new Error(
			"BigQuery demo cohort is empty; cannot bind Firebase client to a customer with transactions",
		);
	}

	if (getApps().length === 0) {
		initializeApp({ projectId: project });
	}

	const clientUid = await ensureUser({
		email: CLIENT_EMAIL,
		password: clientPassword,
		displayName: "Cliente demo",
		role: "client",
	});
	const operatorUid = await ensureUser({
		email: OPERATOR_EMAIL,
		password: operatorPassword,
		displayName: "Operador demo",
		role: "operator",
	});

	const firestore = new Firestore({ projectId: project });
	const profiles = new FirestoreUserProfileStore(firestore);
	await profiles.upsert({
		tenantId: DEMO_TENANT_ID,
		userId: clientUid,
		roles: ["customer"],
		capabilities: [...customerCapabilities],
		status: "active",
		displayLabel: "Cliente Firebase demo",
	});
	await profiles.upsert({
		tenantId: DEMO_TENANT_ID,
		userId: operatorUid,
		roles: ["backoffice"],
		capabilities: [...backofficeCapabilities],
		status: "active",
		displayLabel: "Operador Firebase demo",
	});

	const bindingId = identityDocId(DEMO_TENANT_ID, clientUid);
	await firestore.collection("customer_identity_bindings").doc(bindingId).set({
		tenantId: DEMO_TENANT_ID,
		userId: clientUid,
		customerId: cohort.customerId,
		status: "active",
		version: "firebase-auth-demo-bq-cohort-v1",
	});

	console.log(
		JSON.stringify({
			stage: "seed-firebase-auth-demo-users",
			mode: "execute",
			project,
			tenantId: DEMO_TENANT_ID,
			clientEmail: CLIENT_EMAIL,
			operatorEmail: OPERATOR_EMAIL,
			clientUidSet: true,
			operatorUidSet: true,
			profilesWritten: 2,
			bindingsWritten: 1,
			bindingSource: "bigquery-cohort",
			cohortActorBound: true,
			containsSourceValues: false,
		}),
	);
}

main().catch((error: unknown) => {
	const message = error instanceof Error ? error.message : String(error);
	console.error(JSON.stringify({ error: message, containsSourceValues: false }));
	process.exit(1);
});
