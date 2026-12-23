import path from "node:path";

/** UTF-16 code unit order (JavaScript string comparison). */
export function comparePath(a: string, b: string) {
	return a < b ? -1 : a > b ? 1 : 0;
}

export function normalizeBaselineKey(raw: string, cwd = process.cwd()) {
	const stripped = raw.replace(/\r$/, "");

	if (stripped.includes("\n") || stripped.includes("\0")) {
		throw new UsageError("path contains invalid characters");
	}

	let relative = stripped;

	if (path.isAbsolute(stripped)) {
		relative = path.relative(cwd, stripped);

		const escaped = relative.startsWith("..") || path.isAbsolute(relative);

		if (escaped) throw new UsageError("path escapes cwd");
	}

	const posix = path.posix.normalize(relative.replaceAll("\\", "/"));

	if (posix.startsWith("/") || posix === "" || posix === "." || posix.split("/").includes("..")) {
		throw new UsageError("invalid path");
	}

	const key = posix.startsWith("./") ? posix.slice(2) : posix;

	return key;
}

export class UsageError extends Error {
	constructor(message: string) {
		super(message);

		this.name = "UsageError";
	}
}
