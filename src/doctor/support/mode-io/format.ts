export function printJson(obj: unknown) {
	console.log(JSON.stringify(obj, null, 2));
}

export function computeRunIdSync() {
	const { createHash } = require("node:crypto");
	const iso = new Date().toISOString().replace(/[:.]/g, "");

	const hash = createHash("sha256")
		.update(process.cwd() + iso)
		.digest("hex")
		.slice(0, 6);

	return `${iso}__${hash}`;
}
