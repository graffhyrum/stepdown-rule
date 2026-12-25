import type { AstNode } from "../ast/nodes.ts";
import type { Rule, RuleContext } from "../oxlint-types.d.ts";
import { isAstNode, isFunctionInit, isIdentifier, isRanged } from "../ast/nodes.ts";
import { identifiersIn, walk } from "../ast/traversal.ts";

type RangedNode = AstNode & { range: [number, number] };

interface NestedFunction {
	readonly name: string;

	readonly node: RangedNode;
}

interface StatementEntry {
	readonly stmt: AstNode;

	readonly nested: NestedFunction | null;
}

export const nestedRule = {
	create(context) {
		return {
			"Program:exit"(program) {
				if (isAstNode(program)) checkNested(program, context);
			}
		};
	}
} satisfies Rule;

function checkNested(program: AstNode, context: RuleContext) {
	const blocks: AstNode[] = [];

	walk(program, (node) => {
		if (node.type === "BlockStatement") blocks.push(node);
	});

	for (const block of blocks) {
		const body = block["body"];

		const stmts = Array.isArray(body) ? body.filter(isRanged) : [];

		const entries: StatementEntry[] = stmts.map((stmt) => ({ stmt, nested: nestedFuncName(stmt) }));

		const nested = new Map<string, RangedNode>();

		for (const entry of entries) {
			if (entry.nested !== null) nested.set(entry.nested.name, entry.nested.node);
		}

		if (nested.size === 0) continue;

		let lastLogic = -1;

		entries.forEach((entry, index) => {
			if (entry.nested === null) lastLogic = index;
		});

		const referenced = new Set<string>();

		const nestedNames = new Set(nested.keys());

		for (const entry of entries) {
			if (entry.nested === null) identifiersIn(entry.stmt, nestedNames, referenced);
		}

		entries.forEach((entry, index) => {
			if (entry.nested !== null && index < lastLogic && !referenced.has(entry.nested.name)) {
				context.report({
					node: entry.nested.node,
					message: `Nested function violation: ${entry.nested.name} should appear after all logic`
				});
			}
		});
	}
}

function nestedFuncName(stmt: RangedNode) {
	const id = stmt["id"];

	if (stmt.type === "FunctionDeclaration" && isIdentifier(id)) {
		return { name: id.name, node: stmt };
	}

	if (stmt.type === "VariableDeclaration") {
		const declarations = stmt["declarations"];

		if (Array.isArray(declarations)) {
			for (const item of declarations) {
				if (!isAstNode(item)) continue;

				const declId = item["id"];

				if (isIdentifier(declId) && isFunctionInit(item["init"])) {
					return { name: declId.name, node: stmt };
				}
			}
		}
	}

	return null;
}
