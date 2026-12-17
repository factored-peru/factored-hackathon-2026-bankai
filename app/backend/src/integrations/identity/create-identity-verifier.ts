import { initializeApp, getApps, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { Env } from "../../config/env.js";
import type { IdentityVerifier } from "../../services/ports/control.js";
import type { UserProfileStore } from "../../services/ports/user-profile.js";
import { FirebaseIdentityVerifier } from "./firebase-identity-verifier.js";

function ensureFirebaseApp(projectId: string): App {
	const existing = getApps()[0];
	if (existing) return existing;
	return initializeApp({ projectId });
}

/**
 * When FIREBASE_AUTH_ENABLED, verify ID tokens with Admin SDK + ADC.
 * Otherwise POST /v1/sessions fails closed (demo path uses /v1/demo/sessions).
 */
export function createIdentityVerifier(
	runtimeEnv: Env,
	profiles: UserProfileStore | null,
): IdentityVerifier {
	if (!runtimeEnv.FIREBASE_AUTH_ENABLED) {
		return {
			async verify() {
				throw new Error("demo_sessions_do_not_accept_identity_tokens");
			},
		};
	}

	const projectId =
		runtimeEnv.FIREBASE_PROJECT_ID.trim() ||
		runtimeEnv.GOOGLE_CLOUD_PROJECT.trim();
	if (!projectId) {
		throw new Error(
			"FIREBASE_AUTH_ENABLED requires FIREBASE_PROJECT_ID or GOOGLE_CLOUD_PROJECT",
		);
	}

	const app = ensureFirebaseApp(projectId);
	return new FirebaseIdentityVerifier(getAuth(app), profiles, {
		defaultTenantId:
			runtimeEnv.AUTH_DEFAULT_TENANT_ID.trim() || "local-development",
		// Claims are a local-development seam only. Product roles/capabilities are
		// always resolved from the durable profile.
		allowClaimCapabilityFallback:
			runtimeEnv.APP_ENV === "dev" && runtimeEnv.DEMO_AUTH_ENABLED,
	});
}
