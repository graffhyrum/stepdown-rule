import ts from "typescript";
import { readOwned_src_engine_types } from "../../types/access";
import type { FunctionInfo } from "../../types/functions";

export function extractFunctionNames(functions: FunctionInfo[]) {
	return new Set(functions.map((f) => readOwned_src_engine_types(f, "name")));
}

export function extractFunctionName(node: ts.Node, sourceFile: ts.SourceFile) {
	if (ts.isFunctionDeclaration(node) && node.name) {
		return node.name.getText(sourceFile);
	}

	if (ts.isVariableStatement(node)) {
		const [declaration] = node.declarationList.declarations;

		if (declaration?.name && ts.isIdentifier(declaration.name)) {
			return declaration.name.getText(sourceFile);
		}
	}

	return null;
}
