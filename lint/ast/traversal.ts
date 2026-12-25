import type { AstNode } from "./nodes.ts";
import { isAstNode, isIdentifier } from "./nodes.ts";

const SKIP_KEYS = new Set(["parent", "loc", "range"]);

export interface CallSite {
	readonly name: string;

	readonly line: number;

	readonly node: AstNode;
}

export function collectCalls(program: AstNode) {
	const calls: CallSite[] = [];

	walk(program, (node) => {
		if (node.type !== "CallExpression") return;

		const callee = node["callee"];

		if (isIdentifier(callee)) calls.push({ name: callee.name, line: lineOf(node), node });
	});

	return calls;
}

export function identifiersIn(node: AstNode, known: ReadonlySet<string>, out: Set<string>) {
	walk(node, (current) => {
		if (current.type !== "Identifier") return;

		const name = current["name"];

		if (typeof name === "string" && known.has(name)) out.add(name);
	});
}

export function walk(node: AstNode, visit: (current: AstNode) => void) {
	visit(node);

	for (const child of childNodes(node)) walk(child, visit);
}

export function childNodes(node: AstNode) {
	const children: AstNode[] = [];

	for (const key of Object.keys(node)) {
		if (SKIP_KEYS.has(key)) continue;

		const value = node[key];

		if (Array.isArray(value)) {
			for (const item of value) if (isAstNode(item)) children.push(item);
		} else if (isAstNode(value)) {
			children.push(value);
		}
	}

	return children;
}

export function lineOf(node: AstNode) {
	const loc = node["loc"];

	if (typeof loc !== "object" || loc === null || !("start" in loc)) return 0;

	const start = loc.start;

	if (typeof start !== "object" || start === null || !("line" in start)) return 0;

	return typeof start.line === "number" ? start.line : 0;
}
