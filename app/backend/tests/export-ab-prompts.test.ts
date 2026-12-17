import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { exportAbPromptsWorkbook } from "../scripts/export-ab-prompts.js";

test("exports the canonical 128 synthetic A/B prompts to a workbook", async () => {
	const directory = await mkdtemp(join(tmpdir(), "bankai-ab-prompts-"));
	const outputPath = join(directory, "ab-evaluation-prompts.xlsx");
	try {
		const result = await exportAbPromptsWorkbook({ outputPath });
		expect(result.promptCount).toBe(128);
		expect((await readFile(outputPath)).byteLength).toBeGreaterThan(0);

		const workbook = XLSX.readFile(outputPath);
		expect(workbook.SheetNames).toEqual(["Prompts", "Resumen"]);
		const promptSheet = workbook.Sheets.Prompts;
		if (!promptSheet) throw new Error("prompts_sheet_missing");
		const prompts = XLSX.utils.sheet_to_json<unknown[]>(promptSheet, {
			header: 1,
		});
		expect(prompts).toHaveLength(129);
		expect(prompts[0]).toContain("Prompt");
		expect(prompts.filter((row) => row[2] === "es")).toHaveLength(64);
		expect(prompts.filter((row) => row[2] === "pt")).toHaveLength(64);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});
