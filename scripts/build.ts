import {
	AgentsAnalyzeEnvelopeJsonSchema,
	AgentsFixEnvelopeJsonSchema,
	FileConfigJsonSchema,
} from "../src/services/config/schema";
import { formatJsonSchema } from "./format-json-schema";

await emitSchemasAndBundles();

export async function emitSchemasAndBundles(): Promise<void> {
	await emitJsBundles();

	await Promise.all([copyConfigSources(), writeJsonSchemas()]);
}

async function emitJsBundles(): Promise<void> {
	await Bun.build({
		entrypoints: ["src/index.ts", "src/cli.ts"],
		outdir: "./dist",
		format: "esm",
		target: "node",
		packages: "external",
	});
}

async function copyConfigSources(): Promise<void> {
	const [schemaText, loaderText] = await Promise.all([
		Bun.file("./src/services/config/schema.ts").text(),
		Bun.file("./src/services/config/loader.ts").text(),
	]);

	await Promise.all([
		Bun.write("./dist/config/schema.js", schemaText),
		Bun.write("./dist/config/loader.js", loaderText),
	]);
}

async function writeJsonSchemas(): Promise<void> {
	const [config, analyze, fix] = await Promise.all([
		formatJsonSchema(FileConfigJsonSchema),
		formatJsonSchema(AgentsAnalyzeEnvelopeJsonSchema),
		formatJsonSchema(AgentsFixEnvelopeJsonSchema),
	]);

	const writes = [
		Bun.write("./dist/stepdown-schema.json", config),
		Bun.write("./dist/agents-analyze-schema.json", analyze),
		Bun.write("./dist/agents-fix-schema.json", fix),
	];

	if (!process.argv.includes("--skip-root-schema")) {
		writes.push(Bun.write("./stepdown-schema.json", config));
	}

	await Promise.all(writes);
}
