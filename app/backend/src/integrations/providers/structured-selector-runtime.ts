import type { Env } from "../../config/env.js";
import { ComposedStructuredQuerySelector } from "../../services/retrieval/structured-selection.js";
import { HeuristicCatalogEntryChooser } from "./heuristic-catalog-entry-chooser.js";
import { TypeSafeEntryChooser } from "./typesafe-entry-chooser.js";
import {
	createVertexGenerateText,
	type GenerateText,
	VertexParameterInterpreter,
} from "./vertex-parameter-interpreter.js";

export type StructuredSelectorSettings = Pick<
	Env,
	| "JEV_ENABLED"
	| "JEV_BASE_URL"
	| "JEV_API_KEY"
	| "JEV_MODEL"
	| "JEV_MIN_CONFIDENCE"
	| "JEV_TIMEOUT_MS"
	| "VERTEX_AI_ENABLED"
	| "VERTEX_AI_PROJECT_ID"
	| "VERTEX_AI_LOCATION"
	| "VERTEX_AI_MODEL"
>;

/**
 * Real selector: JEV (or heuristic fallback) chooses the catalog entry; Vertex
 * fills parameters. Vertex must be on unless a generate override is injected.
 */
export async function createStructuredSelector(
	settings: StructuredSelectorSettings,
	overrides: { fetch?: typeof fetch; generate?: GenerateText } = {},
): Promise<ComposedStructuredQuerySelector> {
	if (!settings.VERTEX_AI_ENABLED && overrides.generate === undefined) {
		throw new Error("structured_selector_vertex_disabled");
	}

	const chooser = settings.JEV_ENABLED
		? new TypeSafeEntryChooser({
				baseUrl: settings.JEV_BASE_URL,
				apiKey: settings.JEV_API_KEY,
				model: settings.JEV_MODEL,
				minConfidence: settings.JEV_MIN_CONFIDENCE,
				timeoutMs: settings.JEV_TIMEOUT_MS,
				...(overrides.fetch === undefined ? {} : { fetch: overrides.fetch }),
			})
		: new HeuristicCatalogEntryChooser();

	return new ComposedStructuredQuerySelector(
		chooser,
		new VertexParameterInterpreter(
			overrides.generate ?? (await createVertexGenerateText(settings)),
		),
	);
}
