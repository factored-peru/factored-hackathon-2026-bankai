export const supportedLocales = ["es-PE", "pt-BR"] as const;
export type SupportedLocale = (typeof supportedLocales)[number];

export type SessionContext = {
	sessionId: string;
	userId: string;
	tenantId: string;
	scopes: string[];
	roles: string[];
	capabilities: string[];
	sessionVersion: number;
	createdAt: string;
	lastSeenAt: string;
	expiresAt: string;
	revokedAt: string | null;
	preferredLocale?: SupportedLocale;
};

export type CreateSessionInput = {
	userId: string;
	tenantId: string;
	scopes: string[];
	roles: string[];
	capabilities: string[];
	preferredLocale?: SupportedLocale;
};

export interface SessionStore {
	get(sessionId: string): Promise<SessionContext | null>;
	create(input: CreateSessionInput): Promise<SessionContext>;
	rotate(sessionId: string): Promise<SessionContext>;
	revoke(sessionId: string, reason: string): Promise<void>;
	updateLocale?(
		sessionId: string,
		preferredLocale: SupportedLocale,
	): Promise<SessionContext | null>;
}

export type MintHandleInput = {
	session: SessionContext;
	toolId: string;
	audience: string;
	purpose: string;
	value: unknown;
	expiresInSeconds: number;
	singleUse: boolean;
};

export type ResolveHandleInput = {
	session: SessionContext;
	handle: string;
	toolId: string;
	audience: string;
	purpose: string;
};

export interface PrivateDataBroker {
	mintHandle(input: MintHandleInput): Promise<string>;
	resolveHandle(input: ResolveHandleInput): Promise<unknown>;
}
