import {
	AgentsAnalyzeEnvelopeJsonSchema,
	AgentsFixEnvelopeJsonSchema
} from "../src/services/config/schema/envelopes";
import { FileConfigJsonSchema } from "../src/services/config/schema/file";
import { formatJsonSchema } from "./format-json-schema";

await emitSchemasAndBundles();

export async function emitSchemasAndBundles() {
	await emitJsBundles();

	await Promise.all([copyConfigSources(), writeJsonSchemas()]);
}

async function emitJsBundles() {
	await Bun.build({
		entrypoints: ["src/index.ts", "src/cli.ts"],
		outdir: "./dist",
		format: "esm",
		target: "node",
		packages: "external"
	});
}

async function copyConfigSources() {
	const names = ["agents", "envelopes", "errors", "file", "project"] as const;
	const loaderText = Bun.file("./src/services/config/loader.ts").text();

	for (const name of names) {
		const schemaText = await Bun.file(`./src/services/config/schema/${name}.ts`).text();

		await Bun.write(`./dist/config/schema/${name}.js`, schemaText);
	}

	await Bun.write("./dist/config/loader.js", await loaderText);
}

async function writeJsonSchemas() {
	const [config, analyze, fix] = await Promise.all([
		formatJsonSchema(FileConfigJsonSchema),
		formatJsonSchema(AgentsAnalyzeEnvelopeJsonSchema),
		formatJsonSchema(AgentsFixEnvelopeJsonSchema)
	]);

	const writes = [
		Bun.write("./dist/stepdown-schema.json", config),
		Bun.write("./dist/agents-analyze-schema.json", analyze),
		Bun.write("./dist/agents-fix-schema.json", fix)
	];

	if (!process.argv.includes("--skip-root-schema")) {
		writes.push(Bun.write("./stepdown-schema.json", config));
	}

	await Promise.all(writes);
}
