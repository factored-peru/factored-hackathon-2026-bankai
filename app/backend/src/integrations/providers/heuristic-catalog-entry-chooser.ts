import type { RagCatalogEntry } from "../../services/retrieval/rag-catalog.js";
import type {
	EntryChoice,
	StructuredEntryChooser,
} from "../../services/retrieval/structured-selection.js";

/**
 * Deterministic catalog judge used when TypeSafe JEV is off (staging control
 * plane). Scores description/id tokens against the user query; never sees SQL.
 */
export class HeuristicCatalogEntryChooser implements StructuredEntryChooser {
	async choose(input: {
		query: string;
		entries: readonly RagCatalogEntry[];
		traceId: string;
	}): Promise<EntryChoice> {
		if (input.entries.length === 0) return { decision: "deny" };
		if (input.entries.length === 1) {
			const only = input.entries[0]!;
			return { decision: "choose", id: only.id, version: only.version };
		}

		const folded = fold(input.query);
		const scored = input.entries
			.map((entry) => ({
				entry,
				score: scoreEntry(folded, entry),
			}))
			.sort((a, b) => b.score - a.score);

		const best = scored[0];
		const second = scored[1];
		if (!best || best.score <= 0) return { decision: "ambiguous" };
		if (second && second.score === best.score) return { decision: "ambiguous" };
		return {
			decision: "choose",
			id: best.entry.id,
			version: best.entry.version,
		};
	}
}

function fold(value: string): string {
	return value
		.toLowerCase()
		.normalize("NFD")
		.replace(/\p{M}/gu, "");
}

function scoreEntry(query: string, entry: RagCatalogEntry): number {
	const haystack = fold(`${entry.id} ${entry.description ?? ""}`);
	const tokens = tokenize(haystack);
	const queryTokens = tokenize(query);
	let score = 0;
	for (const token of queryTokens) {
		if (token.length < 3) continue;
		if (haystack.includes(token)) score += 2;
		else if (tokens.some((t) => t.includes(token) || token.includes(t)))
			score += 1;
	}
	// Prefer ledger-ish plans for movement/transaction wording.
	if (
		/(movim|transacc|compra|cargo|ultim)/.test(query) &&
		/(transaction|movement|ledger|compra|cargo)/.test(haystack)
	) {
		score += 3;
	}
	if (
		/(producto|tarjeta|cuenta|saldo|balance)/.test(query) &&
		/(product|card|account|balance|saldo)/.test(haystack)
	) {
		score += 3;
	}
	return score;
}

function tokenize(value: string): string[] {
	return value.split(/[^a-z0-9_]+/).filter((t) => t.length > 0);
}
