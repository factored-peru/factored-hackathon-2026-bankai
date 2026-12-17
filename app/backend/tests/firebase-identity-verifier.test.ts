import { describe, expect, test } from "bun:test";
import {
	FirebaseIdentityVerifier,
	mapFirebaseRoleToSessionRoles,
} from "../src/integrations/identity/firebase-identity-verifier.js";
import type { UserProfileStore } from "../src/services/ports/user-profile.js";

describe("mapFirebaseRoleToSessionRoles", () => {
	test("maps ADR client/operator and demo aliases", () => {
		expect(mapFirebaseRoleToSessionRoles("client")?.roles).toEqual([
			"customer",
		]);
		expect(mapFirebaseRoleToSessionRoles("operator")?.roles).toEqual([
			"backoffice",
		]);
		expect(mapFirebaseRoleToSessionRoles("customer")?.roles).toEqual([
			"customer",
		]);
		expect(mapFirebaseRoleToSessionRoles("backoffice")?.roles).toEqual([
			"backoffice",
		]);
		expect(mapFirebaseRoleToSessionRoles("admin")).toBeNull();
	});
});

describe("FirebaseIdentityVerifier", () => {
	test("fail-closed on invalid token", async () => {
		const verifier = new FirebaseIdentityVerifier(
			{
				async verifyIdToken() {
					throw new Error("bad");
				},
			},
			null,
			{ defaultTenantId: "demo-bankai", allowClaimCapabilityFallback: true },
		);
		await expect(verifier.verify("x")).rejects.toThrow(
			"firebase_id_token_invalid",
		);
	});

	test("requires role claim", async () => {
		const verifier = new FirebaseIdentityVerifier(
			{
				async verifyIdToken() {
					return { uid: "u1" } as never;
				},
			},
			null,
			{ defaultTenantId: "demo-bankai", allowClaimCapabilityFallback: true },
		);
		await expect(verifier.verify("tok")).rejects.toThrow(
			"firebase_role_claim_missing_or_unsupported",
		);
	});

	test("uses Firestore profile when present", async () => {
		const profiles: UserProfileStore = {
			async get() {
				return {
					tenantId: "demo-bankai",
					userId: "uid-op",
					roles: ["backoffice"],
					capabilities: ["dispute.escalation.decide"],
					status: "active",
					displayLabel: "op",
					updatedAt: new Date().toISOString(),
				};
			},
			async upsert(input) {
				return {
					...input,
					status: input.status ?? "active",
					displayLabel: input.displayLabel ?? null,
					updatedAt: new Date().toISOString(),
					roles: [...input.roles],
					capabilities: [...input.capabilities],
				};
			},
		};
		const verifier = new FirebaseIdentityVerifier(
			{
				async verifyIdToken() {
					return {
						uid: "uid-op",
						role: "operator",
						tenantId: "demo-bankai",
					} as never;
				},
			},
			profiles,
			{ defaultTenantId: "demo-bankai" },
		);
		const identity = await verifier.verify("tok");
		expect(identity.userId).toBe("uid-op");
		expect(identity.roles).toEqual(["backoffice"]);
		expect(identity.capabilities).toContain("dispute.escalation.decide");
		expect(identity.authStrength).toBe("firebase_id_token");
	});

	test("fail-closed without profile when fallback disabled", async () => {
		const verifier = new FirebaseIdentityVerifier(
			{
				async verifyIdToken() {
					return {
						uid: "uid-c",
						role: "client",
						tenantId: "demo-bankai",
					} as never;
				},
			},
			{
				async get() {
					return null;
				},
				async upsert() {
					throw new Error("unused");
				},
			},
			{ defaultTenantId: "demo-bankai", allowClaimCapabilityFallback: false },
		);
		await expect(verifier.verify("tok")).rejects.toThrow(
			"firebase_user_profile_required",
		);
	});
});
