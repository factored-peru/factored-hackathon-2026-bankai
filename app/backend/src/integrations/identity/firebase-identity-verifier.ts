import type { Auth } from "firebase-admin/auth";
import type { IdentityVerifier } from "../../services/ports/control.js";
import type { UserProfileStore } from "../../services/ports/user-profile.js";

/** ADR 0006 custom claims on Firebase ID tokens. */
export type FirebaseAuthClaims = Readonly<{
	role?: unknown;
	tenantId?: unknown;
}>;

const CLIENT_CAPABILITIES = [
	"dispute.read",
	"dispute.transaction.read",
	"dispute.escalation.request",
	"conversation:write",
] as const;

const OPERATOR_CAPABILITIES = [
	"dispute.read",
	"dispute.transaction.read",
	"conversation:read:any",
	"dispute.escalation.decide",
] as const;

export function mapFirebaseRoleToSessionRoles(
	claimRole: string,
): { roles: string[]; capabilities: readonly string[] } | null {
	const normalized = claimRole.trim().toLowerCase();
	if (normalized === "client" || normalized === "customer") {
		return { roles: ["customer"], capabilities: CLIENT_CAPABILITIES };
	}
	if (normalized === "operator" || normalized === "backoffice") {
		return { roles: ["backoffice"], capabilities: OPERATOR_CAPABILITIES };
	}
	return null;
}

/**
 * Verifies Firebase ID tokens and resolves tenant/role/capabilities.
 * Capabilities prefer durable Firestore user_profiles; otherwise claim role
 * defaults are used only when `allowClaimCapabilityFallback` is true (tests).
 */
export class FirebaseIdentityVerifier implements IdentityVerifier {
	constructor(
		private readonly auth: Pick<Auth, "verifyIdToken">,
		private readonly profiles: UserProfileStore | null,
		private readonly options: {
			defaultTenantId: string;
			allowClaimCapabilityFallback?: boolean;
		},
	) {}

	async verify(token: string): Promise<{
		userId: string;
		tenantId: string;
		roles: string[];
		capabilities: string[];
		authStrength: string;
	}> {
		let decoded: Awaited<ReturnType<Auth["verifyIdToken"]>>;
		try {
			// Signature/exp/aud check only. Revocation lookup needs extra IAM on
			// Cloud Run; fail-closed on invalid/expired tokens still applies.
			decoded = await this.auth.verifyIdToken(token);
		} catch (cause) {
			const detail =
				cause instanceof Error ? cause.message : "verify_failed";
			throw new Error(`firebase_id_token_invalid:${detail}`);
		}

		const claims = decoded as typeof decoded & FirebaseAuthClaims;
		const claimRole =
			typeof claims.role === "string" ? claims.role : undefined;
		const claimTenant =
			typeof claims.tenantId === "string" && claims.tenantId.trim().length > 0
				? claims.tenantId.trim()
				: this.options.defaultTenantId;
		if (!this.options.allowClaimCapabilityFallback && claimTenant !== this.options.defaultTenantId) {
			throw new Error("firebase_tenant_claim_not_authorized");
		}

		const userId = decoded.uid;
		const profile = this.profiles
			? await this.profiles.get(claimTenant, userId)
			: null;

		if (profile) {
			if (profile.status !== "active") {
				throw new Error("firebase_user_profile_revoked");
			}
			return {
				userId,
				tenantId: profile.tenantId,
				roles: [...profile.roles],
				capabilities: [...profile.capabilities],
				authStrength: "firebase_id_token",
			};
		}

		if (!this.options.allowClaimCapabilityFallback) {
			throw new Error("firebase_user_profile_required");
		}

		const mapped = claimRole
			? mapFirebaseRoleToSessionRoles(claimRole)
			: null;
		if (!mapped) {
			throw new Error("firebase_role_claim_missing_or_unsupported");
		}

		return {
			userId,
			tenantId: claimTenant,
			roles: [...mapped.roles],
			capabilities: [...mapped.capabilities],
			authStrength: "firebase_id_token",
		};
	}
}
