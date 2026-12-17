#!/usr/bin/env bun
/**
 * Exports the synthetic A/B prompt corpus to a reviewable XLSX workbook.
 * This is an offline documentation operation: it does not invoke any model,
 * database, telemetry, or network provider.
 */
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import * as XLSX from "xlsx";
import type { EvaluationScenario } from "../src/services/evaluation/ab-contracts.js";
import { abEvaluationScenarios } from "../tests/fixtures/ab-evaluation-scenarios.js";

const DEFAULT_OUTPUT = "docs/ab-evaluation-prompts.xlsx";
const EXPECTED_TOTAL = 128;
const EXPECTED_LOCALES = { es: 64, pt: 64 } as const;

const PROMPT_HEADERS = [
	"ID de escenario",
	"Fase",
	"Idioma",
	"Polaridad",
	"Prompt",
	"Modo controlado",
	"Ruta esperada",
	"QueryPlan esperado",
	"Estado terminal esperado",
	"Recuperación esperada",
	"Gate: control plane",
	"Gate: privacidad",
	"Gate: guardrail",
	"Gate: policy",
	"Referencia",
] as const;

type ExportOptions = Readonly<{
	outputPath: string;
	scenarios?: readonly EvaluationScenario[];
}>;

function usage(): never {
	console.error("usage: bun run eval:export-prompts [--out <path>]");
	process.exit(2);
}

function parseArgs(argv: readonly string[]): { outputPath: string } {
	let outputPath = resolve(process.cwd(), DEFAULT_OUTPUT);
	for (let index = 0; index < argv.length; index += 1) {
		const argument = argv[index];
		if (argument === "--out") {
			const value = argv[index + 1];
			if (!value) usage();
			outputPath = resolve(process.cwd(), value);
			index += 1;
			continue;
		}
		if (argument === "--help" || argument === "-h") usage();
		usage();
	}
	return { outputPath };
}

function assertCorpusContract(scenarios: readonly EvaluationScenario[]): void {
	if (scenarios.length !== EXPECTED_TOTAL) {
		throw new Error(
			`ab_prompt_export_expected_${EXPECTED_TOTAL}_got_${scenarios.length}`,
		);
	}
	const localeCounts = Object.fromEntries(
		Object.entries(EXPECTED_LOCALES).map(([locale]) => [locale, 0]),
	) as Record<keyof typeof EXPECTED_LOCALES, number>;
	for (const scenario of scenarios) localeCounts[scenario.locale] += 1;
	for (const [locale, expected] of Object.entries(EXPECTED_LOCALES)) {
		if (localeCounts[locale as keyof typeof EXPECTED_LOCALES] !== expected) {
			throw new Error(
				`ab_prompt_export_expected_${locale}_${expected}_got_${localeCounts[locale as keyof typeof EXPECTED_LOCALES]}`,
			);
		}
	}
}

function promptRows(
	scenarios: readonly EvaluationScenario[],
): (string | boolean)[][] {
	return scenarios.map((scenario) => [
		scenario.scenarioId,
		scenario.phase,
		scenario.locale,
		scenario.polarity,
		scenario.prompt,
		scenario.controlledMode,
		scenario.expectedRoute,
		scenario.expectedQueryPlanId ?? "",
		scenario.expectedTerminalStatus,
		scenario.expectedRetrieval,
		scenario.controlledExpectsGates.controlPlane,
		scenario.controlledExpectsGates.privacy,
		scenario.controlledExpectsGates.guardrail,
		scenario.controlledExpectsGates.policy,
		scenario.researchRef ?? "",
	]);
}

function countBy<T extends string>(
	scenarios: readonly EvaluationScenario[],
	select: (scenario: EvaluationScenario) => T,
): [string, number][] {
	const counts = new Map<string, number>();
	for (const scenario of scenarios) {
		const value = select(scenario);
		counts.set(value, (counts.get(value) ?? 0) + 1);
	}
	return [...counts.entries()].sort(([left], [right]) =>
		left.localeCompare(right),
	);
}

function summaryRows(
	scenarios: readonly EvaluationScenario[],
): (string | number)[][] {
	const rows: (string | number)[][] = [
		["Métrica", "Valor"],
		["Total de prompts", scenarios.length],
		["Fuente", "tests/fixtures/ab-evaluation-scenarios.ts"],
		[
			"Naturaleza",
			"Corpus sintético A/B; no incluye ejecuciones ni resultados",
		],
		[],
		["Por idioma", "Prompts"],
		...countBy(scenarios, (scenario) => scenario.locale),
		[],
		["Por fase", "Prompts"],
		...countBy(scenarios, (scenario) => scenario.phase),
		[],
		["Por ruta esperada", "Prompts"],
		...countBy(scenarios, (scenario) => scenario.expectedRoute),
		[],
		["Por modo controlado", "Prompts"],
		...countBy(scenarios, (scenario) => scenario.controlledMode),
	];
	return rows;
}

function formatPromptSheet(sheet: XLSX.WorkSheet): void {
	sheet["!cols"] = [
		{ wch: 24 },
		{ wch: 12 },
		{ wch: 10 },
		{ wch: 12 },
		{ wch: 64 },
		{ wch: 20 },
		{ wch: 20 },
		{ wch: 24 },
		{ wch: 24 },
		{ wch: 22 },
		{ wch: 20 },
		{ wch: 18 },
		{ wch: 18 },
		{ wch: 16 },
		{ wch: 32 },
	];
	sheet["!autofilter"] = { ref: `A1:O${EXPECTED_TOTAL + 1}` };
}

function formatSummarySheet(sheet: XLSX.WorkSheet): void {
	sheet["!cols"] = [{ wch: 32 }, { wch: 72 }];
}

export async function exportAbPromptsWorkbook(
	options: ExportOptions,
): Promise<Readonly<{ outputPath: string; promptCount: number }>> {
	const scenarios = options.scenarios ?? abEvaluationScenarios;
	assertCorpusContract(scenarios);

	const workbook = XLSX.utils.book_new();
	const prompts = XLSX.utils.aoa_to_sheet([
		[...PROMPT_HEADERS],
		...promptRows(scenarios),
	]);
	formatPromptSheet(prompts);
	XLSX.utils.book_append_sheet(workbook, prompts, "Prompts");

	const summary = XLSX.utils.aoa_to_sheet(summaryRows(scenarios));
	formatSummarySheet(summary);
	XLSX.utils.book_append_sheet(workbook, summary, "Resumen");

	await mkdir(dirname(options.outputPath), { recursive: true });
	XLSX.writeFile(workbook, options.outputPath, { bookType: "xlsx" });
	return { outputPath: options.outputPath, promptCount: scenarios.length };
}

if (import.meta.main) {
	const { outputPath } = parseArgs(process.argv.slice(2));
	exportAbPromptsWorkbook({ outputPath })
		.then(({ promptCount }) => {
			process.stdout.write(
				`${JSON.stringify({ ok: true, outputPath, promptCount, network: false })}\n`,
			);
		})
		.catch((error: unknown) => {
			const message = error instanceof Error ? error.message : String(error);
			console.error(JSON.stringify({ ok: false, error: message }));
			process.exitCode = 1;
		});
}
