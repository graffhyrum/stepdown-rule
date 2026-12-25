import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];

if (!dir) throw new Error("usage: bun blood-port/gen-corpus.mjs <dir>");

mkdirSync(dir, { recursive: true });

const files = [];

for (let i = 0; i < 20; i++) {
	const arrow = i % 3 === 0;
	const expanded = i % 4 === 1;
	const header = i % 2 === 0 ? "// case " + i : "/**\n * case " + i + "\n */";
	const params = expanded ? "first: string,\n\tsecond: number" : "a: string, b: number";

	const helper = arrow
		? `const helper${i} = (${params}): string => {\n\treturn \`h${i}:\${a}-\${b}\`;\n};`
		: `export function helper${i}(${params}): string {\n\treturn "h${i}:" + a + "-" + b;\n}`;

	const body = arrow
		? `\tconst result = helper${i}(x, ${i});\n\treturn result.toUpperCase();`
		: `\tconst result = helper${i}(x, ${i});\n\treturn result.trim();`;

	files.push(
		`case-${String(i).padStart(2, "0")}.ts`,
		`${header}

${helper}

export function caller${i}(x: string): string {
${body}
}
`
	);
}

for (let i = 0; i < 10; i++) {
	const trailing = i % 2 === 0 ? " // trailing" : "";

	files.push(
		`comments-${String(i).padStart(2, "0")}.ts`,
		`// leading${trailing}

/* block comment */
function low${i}(a: number): number {
	// inner comment
	return a + ${i};
}

/**
 * docs
 */
function high${i}(b: number): number {

	const value = low${i}(b);

	return value * 2;
}
`
	);
}

for (let i = 0; i < 10; i++) {
	const decl =
		i % 2 === 0 ? `function nested${i}() { return ${i}; }` : `const nested${i} = () => ${i};`;

	files.push(
		`nested-${String(i).padStart(2, "0")}.ts`,
		`export function outer${i}(x: number): number {
	${decl}
	console.log("logic ${i}");
	return x + nested${i}();
}
`
	);
}

for (let i = 0; i < 10; i++) {
	files.push(
		`complex-${String(i).padStart(2, "0")}.ts`,
		`interface Opt${i} { flag: boolean; label: string }

const config${i}: Opt${i} = { flag: true, label: "v${i}" };

function pick${i}(o: Opt${i}): string {
	return o.flag ? o.label : "none";
}

export function run${i}(items: number[]): string {
	const chosen = pick${i}(config${i});
	const mapped = items.map((n) => \`\${chosen}:\${n}\`);
	if (mapped.length > 0) {
		return mapped.join(",");
	}
	try {
		return String(items[0] ?? ${i});
	} catch {
		return "error";
	}
}
`
	);
}

let written = 0;

for (let i = 0; i < files.length; i += 2) {
	writeFileSync(join(dir, files[i]), files[i + 1]);

	written += 1;
}

console.log(`generated ${written} files in ${dir}`);
