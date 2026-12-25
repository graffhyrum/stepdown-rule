import type { AstNode } from "./nodes.ts";
import { isAstNode, isFunctionInit, isIdentifier } from "./nodes.ts";
import { lineOf } from "./traversal.ts";

const ANONYMOUS = "<anonymous>";

export interface TopLevelFunction {
	readonly name: string;

	readonly line: number;
}

export function topLevelFunctions(program: AstNode) {
	const funcs: TopLevelFunction[] = [];

	const body = program["body"];

	if (!Array.isArray(body)) return funcs;

	for (const stmt of body) {
		if (!isAstNode(stmt)) continue;

		const id = stmt["id"];

		if (stmt.type === "FunctionDeclaration" && isIdentifier(id)) {
			funcs.push({ name: id.name, line: lineOf(stmt) });
		} else if (stmt.type === "ExportNamedDeclaration") {
			const declaration = stmt["declaration"];

			if (!isAstNode(declaration)) continue;

			const declId = declaration["id"];

			if (declaration.type === "FunctionDeclaration" && isIdentifier(declId)) {
				funcs.push({ name: declId.name, line: lineOf(declaration) });
			} else if (declaration.type === "VariableDeclaration") {
				variableFunctions(declaration, funcs);
			}
		} else if (stmt.type === "VariableDeclaration") {
			variableFunctions(stmt, funcs);
		}
	}

	return funcs;
}

export function enclosingFunctionName(node: AstNode, known: ReadonlySet<string>) {
	let current = node.parent;

	let sawFunction = false;

	while (isAstNode(current) && current.type !== "Program") {
		if (
			current.type === "FunctionDeclaration" ||
			current.type === "FunctionExpression" ||
			current.type === "ArrowFunctionExpression"
		) {
			sawFunction = true;

			const name = functionName(current);

			if (name !== null && known.has(name)) return name;
		}

		current = current.parent;
	}

	return sawFunction ? ANONYMOUS : null;
}

export function variableFunctions(decl: AstNode, funcs: TopLevelFunction[]) {
	const declarations = decl["declarations"];

	if (!Array.isArray(declarations)) return;

	for (const item of declarations) {
		if (!isAstNode(item)) continue;

		const id = item["id"];

		if (isIdentifier(id) && isFunctionInit(item["init"])) {
			funcs.push({ name: id.name, line: lineOf(decl) });
		}
	}
}

export function functionName(node: AstNode) {
	const id = node["id"];

	if (isIdentifier(id)) return id.name;

	const parent = node.parent;

	if (isAstNode(parent) && parent.type === "VariableDeclarator") {
		const parentId = parent["id"];

		if (isIdentifier(parentId)) return parentId.name;
	}

	return null;
}
